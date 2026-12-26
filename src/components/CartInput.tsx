"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { compressScreenshot } from "@/lib/compressImage";

const MAX_PDF_WARNING_BYTES = 3.5 * 1024 * 1024;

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
    <section className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-tight text-zinc-900">
          1. Your Cart
        </h2>
        <span className="text-xs text-zinc-500">Screenshot or manual</span>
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
            ? "border-amber-500 bg-amber-50/70"
            : screenshot
              ? "border-zinc-300 bg-zinc-50"
              : "border-zinc-300 bg-zinc-50/60 hover:border-zinc-400 hover:bg-zinc-50"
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
          <div className="flex items-center justify-center gap-2.5 p-5 text-xs font-medium text-zinc-600">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-800" />
            <span>Optimizing screenshot…</span>
          </div>
        ) : screenshot ? (
          <div className="flex items-center gap-3 p-3">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Cart screenshot preview"
                className="h-14 w-14 shrink-0 rounded-lg border border-zinc-200 object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-xs font-semibold text-zinc-600">
                PDF
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-zinc-900">
                {screenshot.name}
              </p>
              <p className="text-xs text-zinc-500">
                {formatBytes(screenshot.size)} · Ready to check
              </p>
              {sizeNote && (
                <p
                  className={`mt-0.5 text-[11px] ${
                    sizeNote.includes("over 3.5 MB")
                      ? "text-amber-700"
                      : "text-emerald-700"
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
              className="min-h-[36px] shrink-0 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
            >
              Remove
            </button>
          </div>
        ) : (
          <label
            htmlFor="cart-screenshot-input"
            className="flex cursor-pointer flex-col items-center justify-center px-4 py-5 text-center"
          >
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-white text-zinc-700 shadow-xs ring-1 ring-zinc-200">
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
            <span className="text-sm font-medium text-zinc-800">
              Drop Zomato, Swiggy, Amazon, or Myntra screenshot
            </span>
            <span className="mt-0.5 text-xs text-zinc-500">
              PNG, JPG, or PDF · automatically optimized
            </span>
          </label>
        )}
      </div>

      {/* Divider */}
      <div className="my-3.5 flex items-center gap-3">
        <div className="h-px flex-1 bg-zinc-200/80" />
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
          or enter manually
        </span>
        <div className="h-px flex-1 bg-zinc-200/80" />
      </div>

      {/* Manual inputs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label
            htmlFor="item-name-input"
            className="mb-1 block text-xs font-medium text-zinc-700"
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
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 disabled:opacity-50"
          />
        </div>
        <div>
          <label
            htmlFor="item-price-input"
            className="mb-1 block text-xs font-medium text-zinc-700"
          >
            Price (₹)
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-500">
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
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 py-2 pl-7 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 disabled:opacity-50"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
