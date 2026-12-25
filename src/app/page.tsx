"use client";

import { useEffect, useState } from "react";
import { CartInput } from "@/components/CartInput";
import { ControlsBar } from "@/components/ControlsBar";
import { ResultsCard } from "@/components/ResultsCard";
import { SavedVault } from "@/components/SavedVault";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { SAMPLE_CARTS } from "@/lib/samples";
import {
  EvaluateResponse,
  Language,
  Persona,
  VaultEntry,
} from "@/lib/types";

const VAULT_STORAGE_KEY = "impulse_bouncer_vault_v1";

export default function HomePage() {
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [itemName, setItemName] = useState("");
  const [price, setPrice] = useState("");
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [pitchText, setPitchText] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [persona, setPersona] = useState<Persona>("parent");
  const [isSample, setIsSample] = useState(false);
  const [sampleIndex, setSampleIndex] = useState(0);

  const [result, setResult] = useState<EvaluateResponse | null>(null);
  const [savedResultKey, setSavedResultKey] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [vault, setVault] = useState<VaultEntry[]>([]);
  const [vaultReady, setVaultReady] = useState(false);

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
  }, []);

  useEffect(() => {
    if (!vaultReady) return;
    try {
      window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
    } catch {
      // Ignore storage quota errors.
    }
  }, [vault, vaultReady]);

  const currentResultKey = result
    ? `${result.extractedItem}-${result.extractedPrice}-${result.verdict}`
    : null;

  const handleLoadSample = () => {
    const sample = SAMPLE_CARTS[sampleIndex % SAMPLE_CARTS.length];
    setSampleIndex((prev) => prev + 1);
    setScreenshot(null);
    setAudioBlob(null);
    setItemName(sample.itemName);
    setPrice(String(sample.price));
    setPitchText(sample.pitchText);
    setIsSample(true);
    setError(null);
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedPrice = Number(price);
    const hasManual =
      itemName.trim().length > 0 && Number.isFinite(parsedPrice) && parsedPrice > 0;

    if (!screenshot && !hasManual) {
      setError(
        "Upload a cart screenshot or enter both an item name and a price (₹) above zero."
      );
      return;
    }

    setIsLoading(true);
    try {
      const formData = new FormData();
      if (screenshot) formData.append("screenshot", screenshot);
      if (audioBlob) formData.append("audio", audioBlob, "pitch.webm");
      formData.append("itemName", itemName.trim());
      formData.append("price", price.trim());
      formData.append("pitchText", pitchText.trim());
      formData.append("language", language);
      formData.append("persona", persona);
      formData.append("isSample", String(isSample));

      const response = await fetch("/api/evaluate", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as EvaluateResponse & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Evaluation failed. Please try again.");
      }

      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong. Please retry."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleWalkAway = (res: EvaluateResponse) => {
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

  const nextSampleBadge = SAMPLE_CARTS[sampleIndex % SAMPLE_CARTS.length].badge;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Header */}
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-amber-100/80 px-3 py-1 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200/80">
            <span>Sarvam AI Year-End Hackathon</span>
            <span className="h-1 w-1 rounded-full bg-amber-600" />
            <span>Mock Mode Ready</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            Impulse-Buy Bouncer
          </h1>
          <p className="mt-1 max-w-xl text-sm text-zinc-600">
            Pause before you pay on Zomato, Swiggy, Amazon, or Myntra. Pitch your
            excuse and let a Desi Parent or Practical Friend roast it in seconds.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadSample}
          disabled={isLoading}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-900 shadow-xs transition hover:border-zinc-900 hover:bg-zinc-50 disabled:opacity-50"
        >
          <span aria-hidden="true">⚡</span>
          <span>Try Sample Swiggy/Amazon Cart</span>
          <span className="hidden text-[10px] font-medium text-zinc-500 sm:inline">
            ({nextSampleBadge.split(" ")[0]})
          </span>
        </button>
      </header>

      {/* Saved Vault banner */}
      <div className="mb-6">
        <SavedVault
          entries={vault}
          onRemove={(id) => setVault((prev) => prev.filter((item) => item.id !== id))}
          onClearAll={() => {
            setVault([]);
            setSavedResultKey(null);
          }}
        />
      </div>

      {/* Main two-column layout */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <form onSubmit={handleEvaluate} className="space-y-4 lg:col-span-6">
          <CartInput
            screenshot={screenshot}
            onScreenshotChange={(file) => {
              setScreenshot(file);
              setIsSample(false);
            }}
            itemName={itemName}
            onItemNameChange={(val) => {
              setItemName(val);
              setIsSample(false);
            }}
            price={price}
            onPriceChange={(val) => {
              setPrice(val);
              setIsSample(false);
            }}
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
            disabled={isLoading}
          />

          <button
            type="submit"
            disabled={isLoading}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-zinc-900 px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-900/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? "Checking Your Impulse…" : "Face the Bouncer"}
          </button>
        </form>

        <div className="lg:sticky lg:top-6 lg:col-span-6">
          <ResultsCard
            result={result}
            isLoading={isLoading}
            error={error}
            alreadySaved={Boolean(
              currentResultKey && savedResultKey === currentResultKey
            )}
            onWalkAway={handleWalkAway}
          />
        </div>
      </div>
    </main>
  );
}
