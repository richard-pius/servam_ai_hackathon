"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { compressScreenshot } from "@/lib/compressImage";
import { formatINR, MAX_RECORDING_SECONDS } from "@/lib/types";

const MAX_PDF_WARNING_BYTES = 3.5 * 1024 * 1024;
const DEFAULT_MONTHLY_SALARY = 50000;
const WORK_HOURS_PER_MONTH = 176; // 22 working days × 8 hours
const SALARY_STORAGE_KEY = "impulse_bouncer_salary_v1";

function readSavedMonthlySalary(): number {
  if (typeof window === "undefined") return DEFAULT_MONTHLY_SALARY;
  try {
    const raw = window.localStorage.getItem(SALARY_STORAGE_KEY);
    if (!raw) return DEFAULT_MONTHLY_SALARY;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MONTHLY_SALARY;
  } catch {
    return DEFAULT_MONTHLY_SALARY;
  }
}

function getIndianEquivalent(amount: number): string {
  if (amount >= 3000) {
    const trips = amount / 1500;
    const label = Number.isInteger(trips) ? String(trips) : trips.toFixed(1);
    return `≈ ${label} ${trips === 1 ? "weekend trip" : "weekend trips"}`;
  }
  if (amount >= 500) {
    const litres = Math.round(amount / 105);
    return `≈ ${litres} L petrol`;
  }
  if (amount < 50) {
    return "< 1 filter coffee";
  }
  const coffees = Math.round(amount / 50);
  return `≈ ${coffees} filter ${coffees === 1 ? "coffee" : "coffees"}`;
}

const DICTATE_MIME_TO_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "mp4",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
};

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface CartInputProps {
  screenshot: File | null;
  onScreenshotChange: (file: File | null) => void;
  itemName: string;
  onItemNameChange: (value: string) => void;
  price: string;
  onPriceChange: (value: string) => void;
  disabled?: boolean;
}

export function CartInput({
  screenshot,
  onScreenshotChange,
  itemName,
  onItemNameChange,
  price,
  onPriceChange,
  disabled = false,
}: CartInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [sizeNote, setSizeNote] = useState<string | null>(null);

  const [isRecordingItem, setIsRecordingItem] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isDictating, setIsDictating] = useState(false);
  const [dictateNote, setDictateNote] = useState<string | null>(null);
  const [dictateError, setDictateError] = useState<string | null>(null);
  const [monthlySalary, setMonthlySalary] = useState(DEFAULT_MONTHLY_SALARY);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanupDictation = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setIsRecordingItem(false);
  };

  useEffect(() => {
    return () => {
      cleanupDictation();
    };
  }, []);

  useEffect(() => {
    const syncSalary = () => setMonthlySalary(readSavedMonthlySalary());
    syncSalary();
    window.addEventListener("storage", syncSalary);
    window.addEventListener("focus", syncSalary);
    return () => {
      window.removeEventListener("storage", syncSalary);
      window.removeEventListener("focus", syncSalary);
    };
  }, []);

  const realityStats = useMemo(() => {
    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) return null;

    const hourlyWage = monthlySalary / WORK_HOURS_PER_MONTH;
    const hoursNeeded = hourlyWage > 0 ? numericPrice / hourlyWage : 0;
    const workLabel =
      hoursNeeded < 1
        ? `${Math.max(1, Math.round(hoursNeeded * 60))} min work`
        : `${hoursNeeded.toFixed(1)} hrs work`;
    const sipValue = Math.round(numericPrice * Math.pow(1.12, 10));

    return {
      workLabel,
      sipLabel: formatINR(sipValue),
      equivalentLabel: getIndianEquivalent(numericPrice),
    };
  }, [price, monthlySalary]);

  const stopDictation = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const uploadDictation = async (blob: Blob, cleanMime: string, ext: string) => {
    setIsDictating(true);
    setDictateError(null);
    setDictateNote(null);
    try {
      const cleanBlob = new Blob([blob], { type: cleanMime });
      const formData = new FormData();
      formData.append("audio", cleanBlob, `cart-item.${ext}`);

      const response = await fetch("/api/dictate", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        item?: string;
        price?: number;
        text?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Couldn't catch the item and price.");
      }

      if (data.item) onItemNameChange(data.item);
      if (typeof data.price === "number" && data.price > 0) {
        onPriceChange(String(Math.round(data.price)));
      }
      if (data.text) {
        setDictateNote(`Heard: "${data.text}"`);
      }
    } catch (err) {
      setDictateError(
        err instanceof Error ? err.message : "Couldn't process the voice clip."
      );
    } finally {
      setIsDictating(false);
    }
  };

  const startDictation = async () => {
    setDictateError(null);
    setDictateNote(null);

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setDictateError(
        "Voice entry isn't supported in this browser. Please type the item and price."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        // Strip ";codecs=..." so /v2/dictate gets a clean MIME type and matching extension.
        const rawBaseMime = (recorder.mimeType || "audio/webm")
          .split(";")[0]
          .trim()
          .toLowerCase();
        const normalizedMime =
          rawBaseMime === "video/webm" ? "audio/webm" : rawBaseMime;
        const cleanMime =
          normalizedMime in DICTATE_MIME_TO_EXT ? normalizedMime : "audio/webm";
        const ext = DICTATE_MIME_TO_EXT[cleanMime] ?? "webm";

        const recordedBlob = new Blob(chunksRef.current, { type: cleanMime });
        cleanupDictation();
        if (recordedBlob.size > 0) {
          void uploadDictation(recordedBlob, cleanMime, ext);
        }
      };

      recorder.start();
      setRecordSeconds(0);
      setIsRecordingItem(true);

      let elapsed = 0;
      timerRef.current = setInterval(() => {
        elapsed += 1;
        setRecordSeconds(elapsed);
        if (elapsed >= MAX_RECORDING_SECONDS) {
          stopDictation();
        }
      }, 1000);
    } catch {
      cleanupDictation();
      setDictateError(
        "Microphone access was denied. Allow mic permission or type the item below."
      );
    }
  };

  const dictateRemaining = Math.max(0, MAX_RECORDING_SECONDS - recordSeconds);

  const previewUrl = useMemo(() => {
    if (!screenshot || !screenshot.type.startsWith("image/")) return null;
    return URL.createObjectURL(screenshot);
  }, [screenshot]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!screenshot) setSizeNote(null);
  }, [screenshot]);

  const handleFile = async (file: File | undefined | null) => {
    if (!file) return;
    const isAllowed =
      file.type === "image/png" ||
      file.type === "image/jpeg" ||
      file.type === "application/pdf";
    if (!isAllowed) return;

    setSizeNote(null);
    if (file.type === "application/pdf") {
      if (file.size > MAX_PDF_WARNING_BYTES) {
        setSizeNote("PDF is over 3.5 MB — consider uploading a smaller screenshot.");
      }
      onScreenshotChange(file);
      return;
    }

    setIsCompressing(true);
    try {
      const compressed = await compressScreenshot(file);
      onScreenshotChange(compressed.file);
      if (compressed.wasCompressed) {
        setSizeNote(
          `Optimized ${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)}`
        );
      }
    } finally {
      setIsCompressing(false);
    }
  };

  return (
    <section className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-[#151820]">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          1. Your Cart
        </h2>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          Screenshot, voice, or manual
        </span>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!disabled) handleFile(e.dataTransfer.files?.[0]);
        }}
        className={`relative rounded-xl border border-dashed transition-colors ${
          isDragging
            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
            : screenshot
              ? "border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900/60"
              : "border-zinc-300 bg-zinc-50/60 hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900/40 dark:hover:border-zinc-500 dark:hover:bg-zinc-900/70"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,application/pdf"
          disabled={disabled}
          onChange={(e) => handleFile(e.target.files?.[0])}
          className="sr-only"
          id="cart-screenshot-input"
        />

        {isCompressing ? (
          <div className="flex items-center justify-center gap-2.5 p-5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-[var(--accent)] dark:border-zinc-700" />
            <span>Optimizing screenshot…</span>
          </div>
        ) : screenshot ? (
          <div className="flex items-center gap-3 p-3">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Cart screenshot preview"
                className="h-14 w-14 shrink-0 rounded-lg border border-zinc-200 object-cover dark:border-zinc-700"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-xs font-semibold text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                PDF
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {screenshot.name}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {formatBytes(screenshot.size)} · Ready to check
              </p>
              {sizeNote && (
                <p
                  className={`mt-0.5 text-[11px] ${
                    sizeNote.includes("over 3.5 MB")
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {sizeNote}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                onScreenshotChange(null);
                setSizeNote(null);
                if (inputRef.current) inputRef.current.value = "";
              }}
              className="min-h-[36px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              Remove
            </button>
          </div>
        ) : (
          <label
            htmlFor="cart-screenshot-input"
            className="flex cursor-pointer flex-col items-center justify-center px-4 py-5 text-center"
          >
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-white text-zinc-700 shadow-xs ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700">
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" x2="12" y1="3" y2="15" />
              </svg>
            </div>
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
              Drop Zomato, Swiggy, Amazon, or Myntra screenshot
            </span>
            <span className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              PNG, JPG, or PDF · automatically optimized
            </span>
          </label>
        )}
      </div>

      {/* Divider */}
      <div className="my-3.5 flex items-center gap-3">
        <div className="h-px flex-1 bg-zinc-200/80 dark:bg-zinc-800" />
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          or speak / enter manually
        </span>
        <div className="h-px flex-1 bg-zinc-200/80 dark:bg-zinc-800" />
      </div>

      {/* Speak Item & Price (Sarvam Dictate) */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {isRecordingItem ? (
          <button
            type="button"
            onClick={stopDictation}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
          >
            <span className="h-2 w-2 animate-pulse rounded-xs bg-white" />
            <span>Stop ({dictateRemaining}s left)</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={disabled || isDictating}
            onClick={startDictation}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-800 transition hover:border-[var(--accent)] hover:text-[var(--accent-text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-[var(--accent)] dark:hover:text-[var(--accent-text)]"
          >
            {isDictating ? (
              <>
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-zinc-300 border-t-[var(--accent)] dark:border-zinc-700" />
                <span>Filling item &amp; price…</span>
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
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" x2="12" y1="19" y2="22" />
                </svg>
                <span>Speak Item &amp; Price</span>
              </>
            )}
          </button>
        )}
        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
          e.g., &ldquo;Swiggy se 649 rupaye ka cheese burst pizza&rdquo;
        </span>
      </div>

      {dictateNote && (
        <p className="mb-3 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200/70 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-800/60">
          {dictateNote}
        </p>
      )}
      {dictateError && (
        <p className="mb-3 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700 ring-1 ring-rose-200/70 dark:bg-rose-950/50 dark:text-rose-200 dark:ring-rose-800/60">
          {dictateError}
        </p>
      )}

      {/* Manual inputs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label
            htmlFor="item-name-input"
            className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Item Name
          </label>
          <input
            id="item-name-input"
            type="text"
            value={itemName}
            disabled={disabled}
            onChange={(e) => onItemNameChange(e.target.value)}
            placeholder="e.g., Cheese Burst Pizza"
            className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--accent)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-900"
          />
        </div>
        <div>
          <label
            htmlFor="item-price-input"
            className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Price (₹)
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-500 dark:text-zinc-400">
              ₹
            </span>
            <input
              id="item-price-input"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={price}
              disabled={disabled}
              onChange={(e) => onPriceChange(e.target.value)}
              placeholder="649"
              className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50/50 py-2 pl-7 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--accent)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-900"
            />
          </div>
        </div>
      </div>

      {realityStats && (
        <div
          aria-live="polite"
          className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-[11px] text-[var(--accent-text)]"
        >
          <span
            className="inline-flex items-center gap-1 font-semibold"
            title={`Based on ${formatINR(monthlySalary)}/month ÷ ${WORK_HOURS_PER_MONTH} hrs`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            <span>{realityStats.workLabel}</span>
          </span>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span className="tabular-nums font-semibold">
            10-yr SIP: {realityStats.sipLabel}
          </span>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span className="font-medium">{realityStats.equivalentLabel}</span>
        </div>
      )}
    </section>
  );
}
