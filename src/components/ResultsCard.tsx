"use client";

import { useEffect, useRef, useState } from "react";
import { SavingsReceiptModal } from "@/components/SavingsReceiptModal";
import {
  ClonedVoice,
  EvaluateResponse,
  formatINR,
  getLanguageBcp47,
  getSarvamTtsLang,
  isIndicScriptLanguage,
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
  alreadyParked?: boolean;
  onWalkAway: (result: EvaluateResponse) => void;
  onParkFor48Hours?: (result: EvaluateResponse) => void;
  clonedVoice?: ClonedVoice | null;
  useClonedVoice?: boolean;
}

const CATEGORY_STYLES: Record<PrismCategory, { bar: string; text: string }> = {
  "Genuine Need": {
    bar: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-400",
  },
  "Late-Night Craving": {
    bar: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-300",
  },
  "Pure FOMO": {
    bar: "bg-rose-500",
    text: "text-rose-700 dark:text-rose-400",
  },
  "Budget Safe": {
    bar: "bg-sky-500",
    text: "text-sky-700 dark:text-sky-400",
  },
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
  alreadyParked = false,
  onWalkAway,
  onParkFor48Hours,
  clonedVoice = null,
  useClonedVoice = false,
}: ResultsCardProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoadingCloneAudio, setIsLoadingCloneAudio] = useState(false);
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
  const [showRomanScript, setShowRomanScript] = useState(false);
  const [isTransliterating, setIsTransliterating] = useState(false);
  const [transliterateError, setTransliterateError] = useState<string | null>(null);
  const [transliterationCache, setTransliterationCache] = useState<Record<string, string>>({});
  const cloneAudioCacheRef = useRef<
    Record<string, { audioBase64: string; mimeType: string }>
  >({});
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
  const [receiptOpen, setReceiptOpen] = useState(false);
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
    setIsLoadingCloneAudio(false);
    setTranslatedVerdict(null);
    setTranslateError(null);
    setShowRomanScript(false);
    setTransliterateError(null);
    setTransliterationCache({});
    setAlternatives(null);
    setAlternativesError(null);
    setReceiptOpen(false);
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
      setShowRomanScript(false);
      setTransliterateError(null);
    } catch (err) {
      setTranslateError(
        err instanceof Error ? err.message : "Couldn't translate right now."
      );
    } finally {
      setIsTranslating(false);
    }
  };

  const handleToggleRomanScript = async () => {
    if (!result || isTransliterating) return;
    const activeLang = translatedVerdict ? translatedVerdict.language : result.language;
    const activeRawText = translatedVerdict ? translatedVerdict.text : result.verdict;
    if (!isIndicScriptLanguage(activeLang)) return;

    if (showRomanScript) {
      setShowRomanScript(false);
      setTransliterateError(null);
      return;
    }

    const cacheKey = `${activeLang}::${activeRawText}`;
    if (transliterationCache[cacheKey]) {
      setShowRomanScript(true);
      setTransliterateError(null);
      return;
    }

    setTransliterateError(null);
    setIsTransliterating(true);
    try {
      const response = await fetch("/api/transliterate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: activeRawText,
          source_language_code: getLanguageBcp47(activeLang),
          target_language_code: "en-IN",
        }),
      });
      const data = (await response.json()) as {
        transliterated_text?: string;
        error?: string;
      };
      if (!response.ok || !data.transliterated_text) {
        throw new Error(data.error || "Couldn't convert to English letters right now.");
      }
      setTransliterationCache((prev) => ({
        ...prev,
        [cacheKey]: data.transliterated_text as string,
      }));
      setShowRomanScript(true);
    } catch (err) {
      setTransliterateError(
        err instanceof Error
          ? err.message
          : "Couldn't convert to English letters right now."
      );
    } finally {
      setIsTransliterating(false);
    }
  };

  const playBase64Audio = (
    base64: string,
    mimeType: string,
    note?: string
  ) => {
    stopPlayback();
    const audio = new Audio(`data:${mimeType};base64,${base64}`);
    audioRef.current = audio;
    setIsSpeaking(true);
    if (note) setAudioNote(note);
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
  };

  const playDefaultVerdictAudio = (
    activeText: string,
    activeLang: Language,
    activeAudioBase64: string | null | undefined,
    activeAudioMimeType: string | null | undefined,
    fallbackNote?: string
  ) => {
    if (activeAudioBase64) {
      playBase64Audio(
        activeAudioBase64,
        activeAudioMimeType || "audio/mpeg",
        fallbackNote
      );
      return;
    }

    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setAudioNote(fallbackNote ?? "Speech synthesis isn't available in this browser.");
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
    setAudioNote(fallbackNote ?? "Using device voice for playback.");
    window.speechSynthesis.speak(utterance);
  };

  const handlePlayAudio = async () => {
    if (!result || isLoadingCloneAudio) return;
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

    if (useClonedVoice && clonedVoice) {
      const cacheKey = `${clonedVoice.voiceId}::${activeLang}::${activeText}`;
      const cached = cloneAudioCacheRef.current[cacheKey];
      if (cached) {
        playBase64Audio(
          cached.audioBase64,
          cached.mimeType,
          `Playing cloned voice: ${clonedVoice.name}`
        );
        return;
      }

      setIsLoadingCloneAudio(true);
      try {
        const response = await fetch("/api/voice-clone/speak", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            voice_id: clonedVoice.voiceId,
            text: activeText,
            language_code: getSarvamTtsLang(activeLang),
          }),
        });
        const data = (await response.json()) as {
          audioBase64?: string | null;
          audioMimeType?: string | null;
          mode?: string;
          error?: string;
        };
        if (response.ok && data.audioBase64) {
          const mimeType = data.audioMimeType || "audio/wav";
          cloneAudioCacheRef.current[cacheKey] = {
            audioBase64: data.audioBase64,
            mimeType,
          };
          playBase64Audio(
            data.audioBase64,
            mimeType,
            `Playing cloned voice: ${clonedVoice.name}`
          );
          return;
        }
        const fallbackNote =
          data.mode === "mock"
            ? "Mock mode: using default voice playback."
            : "Cloned voice unavailable — playing default voice.";
        playDefaultVerdictAudio(
          activeText,
          activeLang,
          activeAudioBase64,
          activeAudioMimeType,
          fallbackNote
        );
      } catch {
        playDefaultVerdictAudio(
          activeText,
          activeLang,
          activeAudioBase64,
          activeAudioMimeType,
          "Cloned voice failed — playing default voice."
        );
      } finally {
        setIsLoadingCloneAudio(false);
      }
      return;
    }

    playDefaultVerdictAudio(
      activeText,
      activeLang,
      activeAudioBase64,
      activeAudioMimeType
    );
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[380px] flex-col items-center justify-center rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-[#151820]">
        <div className="mb-4 h-10 w-10 animate-spin rounded-full border-3 border-zinc-200 border-t-[var(--accent)] dark:border-zinc-700" />
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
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
                    ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)] ring-1 ring-[var(--accent-border)]"
                    : done
                      ? "bg-emerald-50/70 font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                      : "text-zinc-400 dark:text-zinc-500"
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    active
                      ? "animate-pulse bg-[var(--accent)] text-white"
                      : done
                        ? "bg-emerald-600 text-white"
                        : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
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
      <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center dark:border-rose-900/70 dark:bg-rose-950/35">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300">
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
        <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
          Couldn&apos;t evaluate cart
        </p>
        <p className="mt-1 max-w-sm text-xs text-rose-700 dark:text-rose-300">
          {error}
        </p>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="flex min-h-[340px] flex-col justify-center rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:min-h-[380px] sm:p-7 dark:border-zinc-800 dark:bg-[#151820]">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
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
          <h3 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Think before you hit Pay
          </h3>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Your reality check appears here in three quick steps.
          </p>
        </div>

        <ol className="mx-auto w-full max-w-sm space-y-2.5">
          {EMPTY_STATE_STEPS.map((item) => (
            <li
              key={item.step}
              className="flex items-start gap-3 rounded-xl border border-zinc-100 bg-zinc-50/80 px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-900/60"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-white">
                {item.step}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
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
      ? "bg-rose-100 text-rose-800 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:ring-rose-800/70"
      : result.impulseScore === 3
        ? "bg-amber-100 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-800/70"
        : "bg-emerald-100 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-800/70";

  const hasValidPrice = result.extractedPrice > 0;
  const sourceLabel =
    result.source === "screenshot"
      ? "From screenshot"
      : result.source === "sample"
        ? "Example cart"
        : "Manual entry";

  return (
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-[#151820]">
      {/* Header: Extracted item & price */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 pb-4 dark:border-zinc-800">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {sourceLabel}
            </span>
          </div>
          <h3 className="break-words text-base font-bold leading-snug text-zinc-900 dark:text-zinc-100">
            {result.extractedItem}
          </h3>
          {hasValidPrice ? (
            <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
              {formatINR(result.extractedPrice)}
            </p>
          ) : (
            <p className="mt-1 inline-flex items-center rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-800/70">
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
        <div className="mt-4 mb-1 space-y-1 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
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
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Impulse Breakdown
          </h4>
          <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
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
                        : "font-medium text-zinc-700 dark:text-zinc-300"
                    }
                  >
                    {category}
                  </span>
                  <span className="tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                    {pct}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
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
      <div className="rounded-xl bg-[var(--accent-soft)] p-4 ring-1 ring-[var(--accent-border)]">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            {result.persona === "parent" ? "Strict Desi Parent" : "Practical Friend"} says
          </span>
          {translatedVerdict && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[var(--accent-border)] bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)] dark:bg-zinc-900/70">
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
                  setShowRomanScript(false);
                  setTransliterateError(null);
                }}
                className="text-[11px] font-semibold text-[var(--accent-text)] underline underline-offset-2 hover:opacity-80"
              >
                Reset to original
              </button>
            </div>
          )}
        </div>
        {(() => {
          const activeLang = translatedVerdict
            ? translatedVerdict.language
            : result.language;
          const activeRawText = translatedVerdict
            ? translatedVerdict.text
            : result.verdict;
          const cacheKey = `${activeLang}::${activeRawText}`;
          const romanText = transliterationCache[cacheKey];
          const showingRoman =
            showRomanScript && isIndicScriptLanguage(activeLang) && Boolean(romanText);
          return (
            <>
              <p className="break-words text-sm font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
                &ldquo;{showingRoman ? romanText : activeRawText}&rdquo;
              </p>
              {showingRoman && (
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                  Phonetic English letters
                </p>
              )}
            </>
          );
        })()}

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            aria-pressed={isSpeaking}
            disabled={isLoadingCloneAudio}
            onClick={handlePlayAudio}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-xs transition focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-70 ${
              isSpeaking
                ? "bg-amber-700 text-white hover:bg-amber-800"
                : "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
            }`}
          >
            {isLoadingCloneAudio ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                <span>Cloned voice…</span>
              </>
            ) : isSpeaking ? (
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

          {isIndicScriptLanguage(
            translatedVerdict ? translatedVerdict.language : result.language
          ) && (
            <button
              type="button"
              disabled={isTransliterating}
              onClick={handleToggleRomanScript}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] transition hover:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-60"
            >
              {isTransliterating ? (
                <>
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-zinc-300 border-t-[var(--accent)] dark:border-zinc-700" />
                  <span>Converting…</span>
                </>
              ) : showRomanScript ? (
                <span>Show original script</span>
              ) : (
                <span>Read in English letters</span>
              )}
            </button>
          )}

          {audioNote && (
            <span className="text-[11px] text-[var(--accent-text)]">
              {audioNote}
            </span>
          )}
        </div>
        {transliterateError && (
          <p className="mt-1.5 text-[11px] text-rose-700 dark:text-rose-300">
            {transliterateError}
          </p>
        )}

        {/* Translate Verdict */}
        <div className="mt-3.5 border-t border-[var(--accent-border)] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="translate-verdict-select"
              className="text-[11px] font-semibold text-[var(--accent-text)]"
            >
              Translate verdict:
            </label>
            <select
              id="translate-verdict-select"
              value={translateTarget}
              disabled={isTranslating}
              onChange={(e) => setTranslateTarget(e.target.value as Language)}
              className="min-h-[36px] max-w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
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
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1 text-xs font-semibold text-zinc-900 transition hover:border-[var(--accent)] hover:text-[var(--accent-text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-[var(--accent)] dark:hover:text-[var(--accent-text)]"
            >
              {isTranslating ? (
                <>
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-zinc-300 border-t-[var(--accent)] dark:border-zinc-700" />
                  <span>Translating…</span>
                </>
              ) : (
                <span>Translate</span>
              )}
            </button>
          </div>
          {translateError && (
            <p className="mt-1.5 text-[11px] text-rose-700 dark:text-rose-300">
              {translateError}
            </p>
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
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-semibold text-zinc-800 transition hover:border-[var(--accent)] hover:text-[var(--accent-text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-[var(--accent)] dark:hover:text-[var(--accent-text)]"
          >
            {isLoadingAlternatives ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-zinc-300 border-t-[var(--accent)] dark:border-zinc-700" />
                <span>Finding cheaper alternatives…</span>
              </>
            ) : (
              <span>Find Cheaper Alternatives</span>
            )}
          </button>
        )}

        {alternativesError && (
          <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700 ring-1 ring-rose-200/70 dark:bg-rose-950/40 dark:text-rose-200 dark:ring-rose-800/60">
            {alternativesError}
          </p>
        )}

        {alternatives && alternatives.length > 0 && (
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Cheaper Alternatives
              </h4>
              <button
                type="button"
                disabled={isLoadingAlternatives}
                onClick={handleFindAlternatives}
                className="text-[11px] font-medium text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline disabled:opacity-50 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                {isLoadingAlternatives ? "Refreshing…" : "Refresh"}
              </button>
            </div>
            <ul className="space-y-2">
              {alternatives.map((alt, idx) => (
                <li
                  key={`${alt.title}-${idx}`}
                  className="rounded-lg bg-white px-3 py-2.5 ring-1 ring-zinc-200/70 dark:bg-[#151820] dark:ring-zinc-800"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {alt.title}
                    </p>
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      Save {formatINR(alt.savingsInr)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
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
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 transition hover:border-[var(--accent)] hover:text-[var(--accent-text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-[var(--accent)] dark:hover:text-[var(--accent-text)]"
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

      {/* Saved Vault & Cooldown Jar Actions */}
      <div
        className={`mt-4 grid gap-2.5 ${
          onParkFor48Hours ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"
        }`}
      >
        <button
          type="button"
          disabled={alreadySaved || !hasValidPrice}
          onClick={() => onWalkAway(result)}
          className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] ${
            alreadySaved
              ? "cursor-default bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60"
              : !hasValidPrice
                ? "cursor-not-allowed bg-zinc-100 text-zinc-500 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700"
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
              ? "Enter price manually to save"
              : alreadySaved
                ? `Saved ${formatINR(result.extractedPrice)}`
                : `I Walked Away (+${formatINR(result.extractedPrice)})`}
          </span>
        </button>

        {onParkFor48Hours && (
          <button
            type="button"
            disabled={alreadyParked || alreadySaved || !hasValidPrice}
            onClick={() => onParkFor48Hours(result)}
            className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] ${
              alreadyParked
                ? "cursor-default border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300"
                : !hasValidPrice || alreadySaved
                  ? "cursor-not-allowed border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] opacity-60"
                  : "border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-200 dark:hover:bg-amber-900/45"
            }`}
          >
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
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span className="text-center">
              {alreadyParked ? "Parked for 48 Hours" : "Park for 48 Hours"}
            </span>
          </button>
        )}
      </div>

      {/* Shareable Savings Receipt */}
      <button
        type="button"
        disabled={!hasValidPrice}
        onClick={() => setReceiptOpen(true)}
        className="mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-text)] transition hover:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:cursor-not-allowed disabled:opacity-50"
      >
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
          <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
          <path d="M8 7h8" />
          <path d="M8 11h8" />
          <path d="M8 15h5" />
        </svg>
        <span>Download Savings Receipt</span>
      </button>

      {/* Pitch echo */}
      <p className="mt-3 break-words text-[11px] text-zinc-400 dark:text-zinc-500">
        Pitch analyzed: &ldquo;{result.transcriptEn}&rdquo;
      </p>

      <SavingsReceiptModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        item={result.extractedItem}
        price={result.extractedPrice}
        impulseScore={result.impulseScore}
        persona={result.persona}
        verdict={(() => {
          const activeLang = translatedVerdict
            ? translatedVerdict.language
            : result.language;
          const activeRawText = translatedVerdict
            ? translatedVerdict.text
            : result.verdict;
          const cacheKey = `${activeLang}::${activeRawText}`;
          const romanText = transliterationCache[cacheKey];
          return showRomanScript &&
            isIndicScriptLanguage(activeLang) &&
            romanText
            ? romanText
            : activeRawText;
        })()}
        topCategory={result.topCategory}
      />
    </div>
  );
}
