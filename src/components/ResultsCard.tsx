"use client";

import { useEffect, useRef, useState } from "react";
import {
  EvaluateResponse,
  formatINR,
  getLanguageBcp47,
  Language,
  LANGUAGE_OPTIONS,
  PRISM_CATEGORIES,
  PrismCategory,
  TRANSLATE_TARGET_OPTIONS,
} from "@/lib/types";

interface ResultsCardProps {
  result: EvaluateResponse | null;
  isLoading: boolean;
  error: string | null;
  alreadySaved: boolean;
  onWalkAway: (result: EvaluateResponse) => void;
}

const CATEGORY_STYLES: Record<PrismCategory, { bar: string; text: string }> = {
  "Genuine Need": { bar: "bg-emerald-500", text: "text-emerald-700" },
  "Late-Night Craving": { bar: "bg-amber-500", text: "text-amber-700" },
  "Pure FOMO": { bar: "bg-rose-500", text: "text-rose-700" },
  "Budget Safe": { bar: "bg-sky-500", text: "text-sky-700" },
};

const LOADING_STEPS = [
  "Reading cart…",
  "Listening to pitch…",
  "Scoring impulse…",
  "Preparing voice verdict…",
];

const EMPTY_STATE_STEPS = [
  {
    step: "1",
    title: "Add your cart",
    detail: "Drop a screenshot or enter the item and price.",
  },
  {
    step: "2",
    title: "Pitch your excuse",
    detail: "Record a quick 15-second voice note or type it.",
  },
  {
    step: "3",
    title: "Get a reality check",
    detail: "See your impulse score and hear a 2-sentence verdict.",
  },
] as const;

export function ResultsCard({
  result,
  isLoading,
  error,
  alreadySaved,
  onWalkAway,
}: ResultsCardProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioNote, setAudioNote] = useState<string | null>(null);
  const [translateTarget, setTranslateTarget] = useState<Language>("hi");
  const [translatedVerdict, setTranslatedVerdict] = useState<{
    text: string;
    language: Language;
    audioBase64: string | null;
    audioMimeType: string | null;
  } | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<
    Array<{
      title: string;
      reason: string;
      savingsInr: number;
      category?: "food" | "shopping" | "habit";
      searchQuery?: string;
      links?: Array<{ label: string; url: string }>;
    }> | null
  >(null);
  const [isLoadingAlternatives, setIsLoadingAlternatives] = useState(false);
  const [alternativesError, setAlternativesError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!isLoading) {
      setStepIndex(0);
      return;
    }
    const id = setInterval(() => {
      setStepIndex((prev) =>
        prev < LOADING_STEPS.length - 1 ? prev + 1 : prev
      );
    }, 900);
    return () => clearInterval(id);
  }, [isLoading]);

  const stopPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  useEffect(() => {
    stopPlayback();
    setAudioNote(null);
    setTranslatedVerdict(null);
    setTranslateError(null);
    setAlternatives(null);
    setAlternativesError(null);
    if (result) {
      const nextDefault = result.language === "hi" ? "en" : "hi";
      setTranslateTarget(nextDefault);
    }
    return () => stopPlayback();
  }, [result]);

  const handleFindAlternatives = async () => {
    if (!result || isLoadingAlternatives) return;
    setAlternativesError(null);
    setIsLoadingAlternatives(true);
    try {
      const response = await fetch("/api/alternatives", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: result.extractedItem,
          price: result.extractedPrice,
          category: result.topCategory,
        }),
      });
      const data = (await response.json()) as {
        alternatives?: Array<{
          title: string;
          reason: string;
          savingsInr: number;
          category?: "food" | "shopping" | "habit";
          searchQuery?: string;
          links?: Array<{ label: string; url: string }>;
        }>;
        error?: string;
      };
      if (!response.ok || !Array.isArray(data.alternatives)) {
        throw new Error(data.error || "Couldn't find alternatives right now.");
      }
      setAlternatives(data.alternatives);
    } catch (err) {
      setAlternativesError(
        err instanceof Error
          ? err.message
          : "Couldn't find alternatives right now."
      );
    } finally {
      setIsLoadingAlternatives(false);
    }
  };

  const handleTranslateVerdict = async () => {
    if (!result || isTranslating) return;
    if (translateTarget === result.language) {
      setTranslatedVerdict(null);
      setTranslateError(null);
      return;
    }

    stopPlayback();
    setAudioNote(null);
    setTranslateError(null);
    setIsTranslating(true);
    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: result.verdict,
          sourceLanguage: result.language,
          targetLanguage: translateTarget,
        }),
      });
      const data = (await response.json()) as {
        translatedText?: string;
        targetLanguage?: Language;
        audioBase64?: string | null;
        audioMimeType?: string | null;
        error?: string;
      };
      if (!response.ok || !data.translatedText) {
        throw new Error(data.error || "Couldn't translate the verdict right now.");
      }
      setTranslatedVerdict({
        text: data.translatedText,
        language: data.targetLanguage ?? translateTarget,
        audioBase64: data.audioBase64 ?? null,
        audioMimeType: data.audioMimeType ?? null,
      });
    } catch (err) {
      setTranslateError(
        err instanceof Error ? err.message : "Couldn't translate right now."
      );
    } finally {
      setIsTranslating(false);
    }
  };

  const handlePlayAudio = () => {
    if (!result) return;
    if (isSpeaking) {
      stopPlayback();
      return;
    }

    setAudioNote(null);

    const activeText = translatedVerdict ? translatedVerdict.text : result.verdict;
    const activeLang = translatedVerdict ? translatedVerdict.language : result.language;
    const activeAudioBase64 = translatedVerdict
      ? translatedVerdict.audioBase64
      : result.audioBase64;
    const activeAudioMimeType = translatedVerdict
      ? translatedVerdict.audioMimeType
      : result.audioMimeType;

    if (activeAudioBase64) {
      const mimeType = activeAudioMimeType || "audio/mpeg";
      const audio = new Audio(`data:${mimeType};base64,${activeAudioBase64}`);
      audioRef.current = audio;
      setIsSpeaking(true);
      audio.onended = () => {
        audioRef.current = null;
        setIsSpeaking(false);
      };
      audio.onerror = () => {
        audioRef.current = null;
        setIsSpeaking(false);
        setAudioNote("Couldn't play the voice clip — tap Play to try again.");
      };
      audio.play().catch(() => {
        audioRef.current = null;
        setIsSpeaking(false);
        setAudioNote("Browser blocked autoplay — tap Play again.");
      });
      return;
    }

    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setAudioNote("Speech synthesis isn't available in this browser.");
      return;
    }

    const utterance = new SpeechSynthesisUtterance(activeText);
    utterance.lang = getLanguageBcp47(activeLang);
    utterance.rate = 1.02;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => {
      setIsSpeaking(false);
      setAudioNote("No matching system voice found for this language.");
    };

    window.speechSynthesis.cancel();
    setIsSpeaking(true);
    setAudioNote("Using device voice for playback.");
    window.speechSynthesis.speak(utterance);
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[380px] flex-col items-center justify-center rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-sm">
        <div className="mb-4 h-10 w-10 animate-spin rounded-full border-3 border-zinc-200 border-t-zinc-900" />
        <p className="text-sm font-semibold text-zinc-900">
          Checking your impulse level…
        </p>
        <ol className="mt-5 w-full max-w-xs space-y-2.5 text-left">
          {LOADING_STEPS.map((label, idx) => {
            const done = idx < stepIndex;
            const active = idx === stepIndex;
            return (
              <li
                key={label}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs transition-colors ${
                  active
                    ? "bg-amber-50 font-semibold text-amber-900 ring-1 ring-amber-200/80"
                    : done
                      ? "bg-emerald-50/70 font-medium text-emerald-800"
                      : "text-zinc-400"
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    active
                      ? "animate-pulse bg-amber-500 text-white"
                      : done
                        ? "bg-emerald-600 text-white"
                        : "bg-zinc-200 text-zinc-500"
                  }`}
                >
                  {done ? "✓" : idx + 1}
                </span>
                <span>{label}</span>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-700">
          <svg
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" x2="12" y1="8" y2="12" />
            <line x1="12" x2="12.01" y1="16" y2="16" />
          </svg>
        </div>
        <p className="text-sm font-semibold text-rose-900">Couldn&apos;t evaluate cart</p>
        <p className="mt-1 max-w-sm text-xs text-rose-700">{error}</p>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="flex min-h-[340px] flex-col justify-center rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:min-h-[380px] sm:p-7">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <svg
              className="h-6 w-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          </div>
          <h3 className="text-base font-bold tracking-tight text-zinc-900">
            Think before you hit Pay
          </h3>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500">
            Your reality check appears here in three quick steps.
          </p>
        </div>

        <ol className="mx-auto w-full max-w-sm space-y-2.5">
          {EMPTY_STATE_STEPS.map((item) => (
            <li
              key={item.step}
              className="flex items-start gap-3 rounded-xl border border-zinc-100 bg-zinc-50/80 px-3.5 py-3"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-bold text-white">
                {item.step}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-900">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">
                  {item.detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  const scoreTone =
    result.impulseScore >= 4
      ? "bg-rose-100 text-rose-800 ring-rose-200"
      : result.impulseScore === 3
        ? "bg-amber-100 text-amber-800 ring-amber-200"
        : "bg-emerald-100 text-emerald-800 ring-emerald-200";

  const hasValidPrice = result.extractedPrice > 0;
  const sourceLabel =
    result.source === "screenshot"
      ? "From screenshot"
      : result.source === "sample"
        ? "Example cart"
        : "Manual entry";

  return (
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm sm:p-5">
      {/* Header: Extracted item & price */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 pb-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-zinc-500">
              {sourceLabel}
            </span>
          </div>
          <h3 className="break-words text-base font-bold leading-snug text-zinc-900">
            {result.extractedItem}
          </h3>
          {hasValidPrice ? (
            <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-zinc-900">
              {formatINR(result.extractedPrice)}
            </p>
          ) : (
            <p className="mt-1 inline-flex items-center rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200/80">
              Price not detected
            </p>
          )}
        </div>

        <div
          className={`shrink-0 rounded-xl px-3 py-2 text-center ring-1 ${scoreTone}`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider opacity-80">
            Impulse
          </p>
          <p className="text-lg font-extrabold leading-tight">
            {result.impulseScore} / 5
          </p>
        </div>
      </div>

      {/* Non-fatal pipeline warnings */}
      {result.warnings && result.warnings.length > 0 && (
        <div className="mt-4 mb-1 space-y-1 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
          {result.warnings.map((warning, idx) => (
            <p key={idx} className="break-words">
              {warning}
            </p>
          ))}
        </div>
      )}

      {/* Impulse Breakdown */}
      <div className="py-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Impulse Breakdown
          </h4>
          <span className="text-xs font-medium text-zinc-700">
            Top: {result.topCategory}
          </span>
        </div>

        <div className="space-y-3">
          {PRISM_CATEGORIES.map((category) => {
            const pct = result.probabilities[category] ?? 0;
            const styles = CATEGORY_STYLES[category];
            const isTop = category === result.topCategory;
            return (
              <div key={category}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span
                    className={
                      isTop
                        ? `font-semibold ${styles.text}`
                        : "font-medium text-zinc-700"
                    }
                  >
                    {category}
                  </span>
                  <span className="tabular-nums font-semibold text-zinc-900">
                    {pct}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ease-out ${styles.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2-Sentence Verdict */}
      <div className="rounded-xl bg-amber-50/80 p-4 ring-1 ring-amber-200/70">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
            {result.persona === "parent" ? "Strict Desi Parent" : "Practical Friend"} says
          </span>
          {translatedVerdict && (
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-200/70 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                Translated to{" "}
                {LANGUAGE_OPTIONS.find((o) => o.id === translatedVerdict.language)?.label ??
                  translatedVerdict.language}
              </span>
              <button
                type="button"
                onClick={() => {
                  stopPlayback();
                  setAudioNote(null);
                  setTranslatedVerdict(null);
                  setTranslateError(null);
                }}
                className="text-[11px] font-semibold text-amber-900 underline underline-offset-2 hover:text-zinc-900"
              >
                Reset to original
              </button>
            </div>
          )}
        </div>
        <p className="break-words text-sm font-medium leading-relaxed text-zinc-900">
          &ldquo;{translatedVerdict ? translatedVerdict.text : result.verdict}&rdquo;
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            aria-pressed={isSpeaking}
            onClick={handlePlayAudio}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-xs transition ${
              isSpeaking
                ? "bg-amber-700 text-white hover:bg-amber-800"
                : "bg-zinc-900 text-white hover:bg-zinc-800"
            }`}
          >
            {isSpeaking ? (
              <>
                <span className="flex items-end gap-0.5" aria-hidden="true">
                  <span className="h-2 w-0.5 animate-pulse rounded-full bg-white" />
                  <span className="h-3.5 w-0.5 animate-pulse rounded-full bg-white [animation-delay:120ms]" />
                  <span className="h-2.5 w-0.5 animate-pulse rounded-full bg-white [animation-delay:240ms]" />
                </span>
                <span>Playing · Stop</span>
              </>
            ) : (
              <>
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
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
                <span>Play Verdict Audio</span>
              </>
            )}
          </button>
          {audioNote && (
            <span className="text-[11px] text-amber-800/80">{audioNote}</span>
          )}
        </div>

        {/* Translate Verdict */}
        <div className="mt-3.5 border-t border-amber-200/70 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="translate-verdict-select"
              className="text-[11px] font-semibold text-amber-900"
            >
              Translate verdict:
            </label>
            <select
              id="translate-verdict-select"
              value={translateTarget}
              disabled={isTranslating}
              onChange={(e) => setTranslateTarget(e.target.value as Language)}
              className="min-h-[36px] rounded-lg border border-amber-300/80 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 focus:border-zinc-900 focus:outline-none disabled:opacity-50"
            >
              {TRANSLATE_TARGET_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} · {opt.nativeLabel}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isTranslating}
              onClick={handleTranslateVerdict}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-950 transition hover:bg-amber-100 disabled:opacity-50"
            >
              {isTranslating ? (
                <>
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-300 border-t-amber-900" />
                  <span>Translating…</span>
                </>
              ) : (
                <span>Translate</span>
              )}
            </button>
          </div>
          {translateError && (
            <p className="mt-1.5 text-[11px] text-rose-700">{translateError}</p>
          )}
        </div>
      </div>

      {/* Cheaper Alternatives (Token Factory) */}
      <div className="mt-4">
        {!alternatives && (
          <button
            type="button"
            disabled={isLoadingAlternatives}
            onClick={handleFindAlternatives}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-semibold text-zinc-800 transition hover:border-zinc-900 hover:bg-white disabled:opacity-60"
          >
            {isLoadingAlternatives ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-800" />
                <span>Finding cheaper alternatives…</span>
              </>
            ) : (
              <span>Find Cheaper Alternatives</span>
            )}
          </button>
        )}

        {alternativesError && (
          <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700 ring-1 ring-rose-200/70">
            {alternativesError}
          </p>
        )}

        {alternatives && alternatives.length > 0 && (
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
                Cheaper Alternatives
              </h4>
              <button
                type="button"
                disabled={isLoadingAlternatives}
                onClick={handleFindAlternatives}
                className="text-[11px] font-medium text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline disabled:opacity-50"
              >
                {isLoadingAlternatives ? "Refreshing…" : "Refresh"}
              </button>
            </div>
            <ul className="space-y-2">
              {alternatives.map((alt, idx) => (
                <li
                  key={`${alt.title}-${idx}`}
                  className="rounded-lg bg-white px-3 py-2.5 ring-1 ring-zinc-200/70"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 text-xs font-semibold text-zinc-900">
                      {alt.title}
                    </p>
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-emerald-800">
                      Save {formatINR(alt.savingsInr)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-600">
                    {alt.reason}
                  </p>
                  {alt.links && alt.links.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {alt.links.map((link) => (
                        <a
                          key={`${link.label}-${link.url}`}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 transition hover:border-zinc-900 hover:bg-white hover:text-zinc-900"
                        >
                          <span>{link.label}</span>
                          <span aria-hidden="true">↗</span>
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Saved Vault Action */}
      <button
        type="button"
        disabled={alreadySaved || !hasValidPrice}
        onClick={() => onWalkAway(result)}
        className={`mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition ${
          alreadySaved
            ? "cursor-default bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
            : !hasValidPrice
              ? "cursor-not-allowed bg-zinc-100 text-zinc-500 ring-1 ring-zinc-200"
              : "bg-emerald-600 text-white shadow-xs hover:bg-emerald-700"
        }`}
      >
        {hasValidPrice && (
          <svg
            className="h-4 w-4 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        )}
        <span className="text-center">
          {!hasValidPrice
            ? "Enter price manually to add to Saved Vault"
            : alreadySaved
              ? `Added ${formatINR(result.extractedPrice)} to Saved Vault`
              : `I Walked Away (+${formatINR(result.extractedPrice)} to Saved Vault)`}
        </span>
      </button>

      {/* Pitch echo */}
      <p className="mt-3 break-words text-[11px] text-zinc-400">
        Pitch analyzed: &ldquo;{result.transcriptEn}&rdquo;
      </p>
    </div>
  );
}
