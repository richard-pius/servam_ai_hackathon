"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_RECORDING_SECONDS } from "@/lib/types";

interface VoiceRecorderProps {
  audioBlob: Blob | null;
  onAudioChange: (blob: Blob | null) => void;
  pitchText: string;
  onPitchTextChange: (value: string) => void;
  disabled?: boolean;
}

export function VoiceRecorder({
  audioBlob,
  onAudioChange,
  pitchText,
  onPitchTextChange,
  disabled = false,
}: VoiceRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [secondsElapsed, setSecondsElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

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
    return () => {
      cleanupRecording();
    };
  }, []);

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const startRecording = async () => {
    setError(null);
    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "Voice recording isn't supported in this browser. Use the text box below instead."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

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
        const recordedBlob = new Blob(chunksRef.current, { type: cleanType });
        if (recordedBlob.size > 0) {
          onAudioChange(recordedBlob);
        }
        cleanupRecording();
      };

      recorder.start();
      setSecondsElapsed(0);
      setIsRecording(true);

      let elapsed = 0;
      timerRef.current = setInterval(() => {
        elapsed += 1;
        setSecondsElapsed(elapsed);
        if (elapsed >= MAX_RECORDING_SECONDS) {
          stopRecording();
        }
      }, 1000);
    } catch {
      cleanupRecording();
      setError(
        "Microphone access was denied. Allow mic permission or type your excuse below."
      );
    }
  };

  const remaining = Math.max(0, MAX_RECORDING_SECONDS - secondsElapsed);
  const progressPct = Math.min(100, (secondsElapsed / MAX_RECORDING_SECONDS) * 100);

  return (
    <section className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-[#151820]">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          2. Pitch Why You Need It
        </h2>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          Max {MAX_RECORDING_SECONDS}s voice
        </span>
      </div>

      {/* Recorder control */}
      <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-zinc-700/80 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {isRecording ? (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
            >
              <span className="h-2.5 w-2.5 animate-pulse rounded-xs bg-white" />
              Stop Recording ({remaining}s left)
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={startRecording}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50"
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
              {audioBlob ? "Re-record Pitch" : "Record 15s Voice Pitch"}
            </button>
          )}

          {audioBlob && !isRecording && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAudioChange(null)}
              className="min-h-[34px] text-xs font-medium text-zinc-500 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Clear audio
            </button>
          )}

          {!isRecording && !audioBlob && (
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              Speak in any of 10 Indian languages, Hinglish, or English
            </span>
          )}
        </div>

        {isRecording && (
          <div className="mt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-rose-100 dark:bg-rose-950/60">
              <div
                className="h-full rounded-full bg-rose-500 transition-all duration-1000 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {audioUrl && !isRecording && (
          <div className="mt-3">
            <audio controls src={audioUrl} className="h-9 w-full" />
          </div>
        )}

        {error && (
          <p className="mt-2.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700 ring-1 ring-rose-200/60 dark:bg-rose-950/50 dark:text-rose-200 dark:ring-rose-800/70">
            {error}
          </p>
        )}
      </div>

      {/* Text fallback */}
      <div className="mt-3">
        <label
          htmlFor="pitch-text-input"
          className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
        >
          Or type your excuse
        </label>
        <textarea
          id="pitch-text-input"
          rows={2}
          value={pitchText}
          disabled={disabled}
          onChange={(e) => onPitchTextChange(e.target.value)}
          placeholder="e.g., It's late and I had a long day, I deserve a treat..."
          className="w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--accent)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-900"
        />
      </div>
    </section>
  );
}
