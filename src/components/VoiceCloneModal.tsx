"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ClonedVoice,
  LANGUAGE_OPTIONS,
  Language,
} from "@/lib/types";

interface VoiceCloneModalProps {
  open: boolean;
  onClose: () => void;
  defaultLanguage: Language;
  existingVoice: ClonedVoice | null;
  onSaveVoice: (voice: ClonedVoice) => void;
  onClearVoice: () => void;
}

const MIN_CLONE_SECONDS = 10;
const MAX_CLONE_SECONDS = 15;

export function VoiceCloneModal({
  open,
  onClose,
  defaultLanguage,
  existingVoice,
  onSaveVoice,
  onClearVoice,
}: VoiceCloneModalProps) {
  const [name, setName] = useState("My Bouncer Voice");
  const [language, setLanguage] = useState<Language>(defaultLanguage);
  const [consentChecked, setConsentChecked] = useState(false);

  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [secondsElapsed, setSecondsElapsed] = useState(0);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedRef = useRef(0);

  const audioUrl = useMemo(() => {
    if (!audioBlob) return null;
    return URL.createObjectURL(audioBlob);
  }, [audioBlob]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const cleanupRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setIsRecording(false);
  };

  useEffect(() => {
    if (open) {
      setLanguage(defaultLanguage);
      setError(null);
      setSuccessNote(null);
    } else {
      cleanupRecording();
    }
  }, [open, defaultLanguage]);

  useEffect(() => {
    return () => cleanupRecording();
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, isSubmitting, onClose]);

  if (!open) return null;

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const startRecording = async () => {
    setError(null);
    setSuccessNote(null);
    setAudioBlob(null);

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError("Voice recording isn't supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      elapsedRef.current = 0;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const rawType = recorder.mimeType || "audio/webm";
        const cleanType = rawType.split(";")[0].trim().toLowerCase() || "audio/webm";
        const recorded = new Blob(chunksRef.current, { type: cleanType });
        if (recorded.size > 0) {
          setAudioBlob(recorded);
          setRecordedDuration(elapsedRef.current);
        }
        cleanupRecording();
      };

      recorder.start();
      setSecondsElapsed(0);
      setIsRecording(true);

      timerRef.current = setInterval(() => {
        elapsedRef.current += 1;
        setSecondsElapsed(elapsedRef.current);
        if (elapsedRef.current >= MAX_CLONE_SECONDS) {
          stopRecording();
        }
      }, 1000);
    } catch {
      cleanupRecording();
      setError(
        "Microphone access was denied. Please allow mic access to clone a voice."
      );
    }
  };

  const handleCreate = async () => {
    if (!audioBlob || isSubmitting) return;
    if (!consentChecked) {
      setError("Please confirm the consent checkbox before creating a voice clone.");
      return;
    }

    setError(null);
    setSuccessNote(null);
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      const extension = audioBlob.type.includes("wav")
        ? "wav"
        : audioBlob.type.includes("mp4")
          ? "mp4"
          : "webm";
      formData.append("file", audioBlob, `voice-clone.${extension}`);
      formData.append("name", name.trim() || "My Bouncer Voice");
      formData.append("language", language);

      const response = await fetch("/api/voice-clone/create", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        voice_id?: string;
        reference_text?: string;
        error?: string;
      };

      if (!response.ok || !data.voice_id) {
        throw new Error(data.error || "Could not create cloned voice.");
      }

      const saved: ClonedVoice = {
        voiceId: data.voice_id,
        name: name.trim() || "My Bouncer Voice",
        language,
        referenceText: data.reference_text ?? "",
        createdAt: new Date().toISOString(),
      };

      onSaveVoice(saved);
      setAudioBlob(null);
      setConsentChecked(false);
      setSuccessNote("Custom voice saved! Toggle 'Use My Cloned Voice' to hear it.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create cloned voice."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const progressPct = Math.min(100, (secondsElapsed / MAX_CLONE_SECONDS) * 100);
  const remaining = Math.max(0, MAX_CLONE_SECONDS - secondsElapsed);
  const isShortClip =
    !isRecording &&
    audioBlob !== null &&
    recordedDuration > 0 &&
    recordedDuration < MIN_CLONE_SECONDS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-clone-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3
              id="voice-clone-title"
              className="text-base font-bold tracking-tight text-[var(--text)]"
            >
              Custom Bouncer Voice
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Record a 10–15s sample to clone your voice via Sarvam Content Studio.
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close voice clone modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)] disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        {/* Existing cloned voice summary */}
        {existingVoice && (
          <div className="mb-4 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                  Saved Cloned Voice
                </p>
                <p className="truncate text-sm font-bold text-[var(--text)]">
                  {existingVoice.name}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  onClearVoice();
                  setSuccessNote(null);
                }}
                className="min-h-[32px] rounded-lg border border-rose-200 bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-800/70 dark:text-rose-300 dark:hover:bg-rose-950/50"
              >
                Remove
              </button>
            </div>
            {existingVoice.referenceText && (
              <p className="mt-1.5 break-words text-[11px] leading-snug text-[var(--text-muted)]">
                &ldquo;{existingVoice.referenceText}&rdquo;
              </p>
            )}
          </div>
        )}

        {/* Voice name & language */}
        <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="voice-clone-name"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Voice label
            </label>
            <input
              id="voice-clone-name"
              type="text"
              maxLength={60}
              disabled={isSubmitting || isRecording}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Strict Amma"
              className="min-h-[38px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50"
            />
          </div>
          <div>
            <label
              htmlFor="voice-clone-lang"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Sample language
            </label>
            <select
              id="voice-clone-lang"
              disabled={isSubmitting || isRecording}
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="min-h-[38px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50"
            >
              {LANGUAGE_OPTIONS.filter((opt) => opt.id !== "hinglish").map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.nativeLabel})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Recorder box */}
        <div className="mb-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {isRecording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700"
              >
                <span className="h-2.5 w-2.5 animate-pulse rounded-xs bg-white" />
                Stop ({remaining}s left)
              </button>
            ) : (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={startRecording}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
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
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" x2="12" y1="19" y2="22" />
                </svg>
                {audioBlob ? "Re-record Clip" : "Record 10–15s Clip"}
              </button>
            )}

            <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
              {isRecording
                ? `${secondsElapsed}s / ${MAX_CLONE_SECONDS}s`
                : "Read any sentence naturally"}
            </span>
          </div>

          {isRecording && (
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-rose-100 dark:bg-rose-950/60">
              <div
                className="h-full rounded-full bg-rose-500 transition-all duration-1000 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}

          {audioUrl && !isRecording && (
            <div className="mt-3">
              <audio controls src={audioUrl} className="h-9 w-full" />
              {isShortClip && (
                <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  Tip: 10–15 seconds gives noticeably better voice cloning quality.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Explicit consent checkbox */}
        <label className="mb-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text)]">
          <input
            type="checkbox"
            checked={consentChecked}
            disabled={isSubmitting}
            onChange={(e) => {
              setConsentChecked(e.target.checked);
              if (error) setError(null);
            }}
            className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
          />
          <span className="leading-snug text-[var(--text-muted)]">
            I confirm this is my own voice (or I have explicit permission from the
            speaker) to clone it for personal bouncer verdicts.
          </span>
        </label>

        {error && (
          <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200/70 dark:bg-rose-950/40 dark:text-rose-200 dark:ring-rose-800/60">
            {error}
          </p>
        )}

        {successNote && (
          <p className="mb-3 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-text)]">
            {successNote}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text)] transition hover:bg-[var(--surface-muted)] disabled:opacity-50"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!audioBlob || !consentChecked || isRecording || isSubmitting}
            onClick={handleCreate}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                <span>Cloning Voice…</span>
              </>
            ) : (
              <span>{existingVoice ? "Replace Cloned Voice" : "Save Cloned Voice"}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
