"use client";

import { useEffect, useState } from "react";
import { CartInput } from "@/components/CartInput";
import { ControlsBar } from "@/components/ControlsBar";
import { CooldownJar } from "@/components/CooldownJar";
import { LiveBouncerCallModal } from "@/components/LiveBouncerCallModal";
import { MoneyPlaybookModal } from "@/components/MoneyPlaybookModal";
import { ResultsCard } from "@/components/ResultsCard";
import { SavedVault } from "@/components/SavedVault";
import { ThemeControls } from "@/components/ThemeControls";
import { VoiceCloneModal } from "@/components/VoiceCloneModal";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { SAMPLE_CARTS, SampleCart } from "@/lib/samples";
import {
  ClonedVoice,
  CooldownEntry,
  EvaluateResponse,
  formatINR,
  Language,
  Persona,
  VaultEntry,
} from "@/lib/types";

const VAULT_STORAGE_KEY = "impulse_bouncer_vault_v1";
const COOLDOWN_STORAGE_KEY = "impulse_bouncer_cooldown_v1";
const CLONED_VOICE_STORAGE_KEY = "impulse_bouncer_cloned_voice_v1";
const COOLDOWN_DURATION_MS = 48 * 60 * 60 * 1000;

interface BouncerClientProps {
  isMockMode: boolean;
}

export function BouncerClient({ isMockMode }: BouncerClientProps) {
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [itemName, setItemName] = useState("");
  const [price, setPrice] = useState("");
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [pitchText, setPitchText] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [persona, setPersona] = useState<Persona>("parent");

  const [result, setResult] = useState<EvaluateResponse | null>(null);
  const [savedResultKey, setSavedResultKey] = useState<string | null>(null);
  const [parkedResultKey, setParkedResultKey] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [vault, setVault] = useState<VaultEntry[]>([]);
  const [vaultReady, setVaultReady] = useState(false);
  const [cooldownItems, setCooldownItems] = useState<CooldownEntry[]>([]);
  const [cooldownReady, setCooldownReady] = useState(false);
  const [clonedVoice, setClonedVoice] = useState<ClonedVoice | null>(null);
  const [clonedVoiceReady, setClonedVoiceReady] = useState(false);
  const [useClonedVoice, setUseClonedVoice] = useState(false);
  const [voiceCloneModalOpen, setVoiceCloneModalOpen] = useState(false);
  const [playbookOpen, setPlaybookOpen] = useState(false);
  const [liveCallOpen, setLiveCallOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setVault(parsed as VaultEntry[]);
        }
      }
    } catch {
      // Ignore malformed localStorage data.
    } finally {
      setVaultReady(true);
    }

    try {
      const rawCooldown = window.localStorage.getItem(COOLDOWN_STORAGE_KEY);
      if (rawCooldown) {
        const parsed = JSON.parse(rawCooldown) as unknown;
        if (Array.isArray(parsed)) {
          setCooldownItems(parsed as CooldownEntry[]);
        }
      }
    } catch {
      // Ignore malformed localStorage data.
    } finally {
      setCooldownReady(true);
    }

    try {
      const rawVoice = window.localStorage.getItem(CLONED_VOICE_STORAGE_KEY);
      if (rawVoice) {
        const parsed = JSON.parse(rawVoice) as Partial<ClonedVoice> | null;
        if (parsed && typeof parsed.voiceId === "string" && parsed.voiceId.trim()) {
          setClonedVoice({
            voiceId: parsed.voiceId,
            name:
              typeof parsed.name === "string" && parsed.name.trim()
                ? parsed.name.trim()
                : "My Bouncer Voice",
            language: (parsed.language as Language) ?? "en",
            referenceText:
              typeof parsed.referenceText === "string" ? parsed.referenceText : "",
            createdAt:
              typeof parsed.createdAt === "string"
                ? parsed.createdAt
                : new Date().toISOString(),
          });
        }
      }
    } catch {
      // Ignore malformed localStorage data.
    } finally {
      setClonedVoiceReady(true);
    }
  }, []);

  useEffect(() => {
    if (!vaultReady) return;
    try {
      window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
    } catch {
      // Ignore storage quota errors.
    }
  }, [vault, vaultReady]);

  useEffect(() => {
    if (!cooldownReady) return;
    try {
      window.localStorage.setItem(
        COOLDOWN_STORAGE_KEY,
        JSON.stringify(cooldownItems)
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [cooldownItems, cooldownReady]);

  useEffect(() => {
    if (!clonedVoiceReady) return;
    try {
      if (clonedVoice) {
        window.localStorage.setItem(
          CLONED_VOICE_STORAGE_KEY,
          JSON.stringify(clonedVoice)
        );
      } else {
        window.localStorage.removeItem(CLONED_VOICE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors.
    }
  }, [clonedVoice, clonedVoiceReady]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const id = setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(id);
  }, [cooldownSeconds]);

  const currentResultKey = result
    ? `${result.extractedItem}-${result.extractedPrice}-${result.verdict}`
    : null;

  const submitEvaluation = async (params: {
    screenshotFile: File | null;
    audioFile: Blob | null;
    itemNameValue: string;
    priceValue: string;
    pitchTextValue: string;
  }) => {
    setError(null);

    const parsedPrice = Number(params.priceValue);
    const hasManual =
      params.itemNameValue.trim().length > 0 &&
      Number.isFinite(parsedPrice) &&
      parsedPrice > 0;

    if (!params.screenshotFile && !hasManual) {
      setError(
        "Upload a cart screenshot or enter both an item name and a price (₹) above zero."
      );
      return;
    }

    if (!isMockMode && cooldownSeconds > 0) {
      setError(
        `Please wait ${cooldownSeconds}s before checking another cart.`
      );
      return;
    }

    setIsLoading(true);
    try {
      const formData = new FormData();
      if (params.screenshotFile) formData.append("screenshot", params.screenshotFile);
      if (params.audioFile) formData.append("audio", params.audioFile, "pitch.webm");
      formData.append("itemName", params.itemNameValue.trim());
      formData.append("price", params.priceValue.trim());
      formData.append("pitchText", params.pitchTextValue.trim());
      formData.append("language", language);
      formData.append("persona", persona);

      const response = await fetch("/api/evaluate", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as EvaluateResponse & { error?: string };
      if (!response.ok) {
        if (response.status === 429) {
          const retryHeader = Number(response.headers.get("retry-after"));
          if (Number.isFinite(retryHeader) && retryHeader > 0) {
            setCooldownSeconds(Math.min(60, Math.ceil(retryHeader)));
          }
        }
        throw new Error(data.error || "Evaluation failed. Please try again.");
      }

      setResult(data);
      if (data.mode === "live") {
        setCooldownSeconds(10);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong. Please retry."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadSample = (sample: SampleCart) => {
    if (isLoading) return;
    const priceStr = String(sample.price);
    setScreenshot(null);
    setAudioBlob(null);
    setItemName(sample.itemName);
    setPrice(priceStr);
    setPitchText(sample.pitchText);
    setError(null);
    void submitEvaluation({
      screenshotFile: null,
      audioFile: null,
      itemNameValue: sample.itemName,
      priceValue: priceStr,
      pitchTextValue: sample.pitchText,
    });
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitEvaluation({
      screenshotFile: screenshot,
      audioFile: audioBlob,
      itemNameValue: itemName,
      priceValue: price,
      pitchTextValue: pitchText,
    });
  };

  const handleWalkAway = (res: EvaluateResponse) => {
    if (res.extractedPrice <= 0) return;
    const key = `${res.extractedItem}-${res.extractedPrice}-${res.verdict}`;
    if (savedResultKey === key) return;

    const entry: VaultEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      item: res.extractedItem,
      price: res.extractedPrice,
      category: res.topCategory,
      impulseScore: res.impulseScore,
      savedAt: new Date().toISOString(),
    };

    setVault((prev) => [entry, ...prev]);
    setSavedResultKey(key);
  };

  const handleParkFor48Hours = (res: EvaluateResponse) => {
    if (res.extractedPrice <= 0) return;
    const key = `${res.extractedItem}-${res.extractedPrice}-${res.verdict}`;
    if (parkedResultKey === key || savedResultKey === key) return;

    const now = Date.now();
    const entry: CooldownEntry = {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      item: res.extractedItem,
      price: res.extractedPrice,
      category: res.topCategory,
      impulseScore: res.impulseScore,
      parkedAt: new Date(now).toISOString(),
      unlockAt: new Date(now + COOLDOWN_DURATION_MS).toISOString(),
    };

    setCooldownItems((prev) => [entry, ...prev]);
    setParkedResultKey(key);
  };

  const handleSkipCooldownToVault = (entry: CooldownEntry) => {
    const vaultEntry: VaultEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      item: entry.item,
      price: entry.price,
      category: entry.category,
      impulseScore: entry.impulseScore,
      savedAt: new Date().toISOString(),
    };
    setVault((prev) => [vaultEntry, ...prev]);
    setCooldownItems((prev) => prev.filter((item) => item.id !== entry.id));
  };

  const submitBlockedByCooldown = !isMockMode && cooldownSeconds > 0;

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-3.5 pb-24 pt-4 sm:px-6 sm:pb-24 sm:pt-8">
      {/* Top utility bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--accent-text)]">
          <span>Powered by Sarvam AI</span>
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaybookOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-zinc-200/90 bg-white/90 px-3 py-1.5 text-xs font-semibold text-zinc-800 shadow-xs transition hover:border-[var(--accent)] hover:text-[var(--accent-text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:text-zinc-200 dark:hover:border-[var(--accent)] dark:hover:text-[var(--accent-text)]"
          >
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
              <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
            </svg>
            <span>Money Tips</span>
          </button>
          <ThemeControls />
        </div>
      </div>

      {/* Header */}
      <header className="mb-5 flex flex-col gap-4 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-50">
            Impulse-Buy Bouncer
          </h1>
          <p className="mt-1 max-w-xl text-sm text-zinc-600 dark:text-zinc-400">
            Pause before you pay on Zomato, Swiggy, Amazon, or Myntra. Pitch your
            excuse and let a Desi Parent or Practical Friend roast it in seconds.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Try an example:
          </span>
          {SAMPLE_CARTS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => handleLoadSample(sample)}
              disabled={isLoading || submitBlockedByCooldown}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-zinc-300/90 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-800 shadow-xs transition hover:border-[var(--accent)] hover:text-[var(--accent-text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-[#151820] dark:text-zinc-100 dark:hover:border-[var(--accent)] dark:hover:text-[var(--accent-text)]"
            >
              <span>{sample.shortLabel}</span>
              <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                {formatINR(sample.price)}
              </span>
            </button>
          ))}
        </div>
      </header>

      {/* Saved Vault banner & Cooldown Jar */}
      <div className="mb-5 space-y-3 sm:mb-6">
        <SavedVault
          entries={vault}
          onRemove={(id) => setVault((prev) => prev.filter((item) => item.id !== id))}
          onClearAll={() => {
            setVault([]);
            setSavedResultKey(null);
          }}
        />
        <CooldownJar
          entries={cooldownItems}
          onSkipToVault={handleSkipCooldownToVault}
          onRemove={(id) =>
            setCooldownItems((prev) => prev.filter((item) => item.id !== id))
          }
        />
      </div>

      {/* Main two-column layout */}
      <div className="grid grid-cols-1 items-start gap-5 sm:gap-6 lg:grid-cols-12">
        <form onSubmit={handleEvaluate} className="space-y-4 lg:col-span-6">
          <CartInput
            screenshot={screenshot}
            onScreenshotChange={setScreenshot}
            itemName={itemName}
            onItemNameChange={setItemName}
            price={price}
            onPriceChange={setPrice}
            disabled={isLoading}
          />

          <VoiceRecorder
            audioBlob={audioBlob}
            onAudioChange={setAudioBlob}
            pitchText={pitchText}
            onPitchTextChange={setPitchText}
            disabled={isLoading}
          />

          <ControlsBar
            language={language}
            onLanguageChange={setLanguage}
            persona={persona}
            onPersonaChange={setPersona}
            clonedVoice={clonedVoice}
            useClonedVoice={useClonedVoice}
            onUseClonedVoiceChange={setUseClonedVoice}
            onOpenVoiceClone={() => setVoiceCloneModalOpen(true)}
            disabled={isLoading}
          />

          <button
            type="submit"
            disabled={isLoading || submitBlockedByCooldown}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading
              ? "Checking Your Impulse…"
              : submitBlockedByCooldown
                ? `Please wait (${cooldownSeconds}s)`
                : "Face the Bouncer"}
          </button>
        </form>

        <div className="min-w-0 lg:sticky lg:top-6 lg:col-span-6">
          <ResultsCard
            result={result}
            isLoading={isLoading}
            error={error}
            alreadySaved={Boolean(
              currentResultKey && savedResultKey === currentResultKey
            )}
            alreadyParked={Boolean(
              currentResultKey && parkedResultKey === currentResultKey
            )}
            onWalkAway={handleWalkAway}
            onParkFor48Hours={handleParkFor48Hours}
            clonedVoice={clonedVoice}
            useClonedVoice={useClonedVoice}
          />
        </div>
      </div>

      {/* Footer */}
      <footer className="mt-8 border-t border-zinc-200/80 pt-5 sm:mt-10 dark:border-zinc-800">
        <div className="flex flex-col items-start justify-between gap-2 text-xs text-zinc-500 sm:flex-row sm:items-center dark:text-zinc-400">
          <p className="max-w-lg leading-relaxed">
            Your cart screenshots and voice notes are processed in real time and
            never stored.
          </p>
          <p className="shrink-0 font-medium text-zinc-600 dark:text-zinc-300">
            Powered by Sarvam AI
          </p>
        </div>
      </footer>

      <MoneyPlaybookModal
        open={playbookOpen}
        onClose={() => setPlaybookOpen(false)}
        initialItemPrice={price}
      />

      <VoiceCloneModal
        open={voiceCloneModalOpen}
        onClose={() => setVoiceCloneModalOpen(false)}
        defaultLanguage={language}
        existingVoice={clonedVoice}
        onSaveVoice={(voice) => {
          setClonedVoice(voice);
          setUseClonedVoice(true);
        }}
        onClearVoice={() => {
          setClonedVoice(null);
          setUseClonedVoice(false);
        }}
      />

      {/* Floating Live Voice Call launcher */}
      {!liveCallOpen && (
        <button
          type="button"
          onClick={() => setLiveCallOpen(true)}
          className="fixed bottom-4 right-4 z-40 inline-flex min-h-[46px] items-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] sm:bottom-6 sm:right-6 sm:px-5 sm:text-sm"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-white" aria-hidden="true" />
          <svg
            className="h-4 w-4 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
          <span>Talk to Bouncer Live</span>
        </button>
      )}

      <LiveBouncerCallModal
        open={liveCallOpen}
        onClose={() => setLiveCallOpen(false)}
        language={language}
        onLanguageChange={setLanguage}
        itemName={itemName}
        price={price}
        isMockMode={isMockMode}
      />
    </main>
  );
}
