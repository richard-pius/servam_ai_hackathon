"use client";

import { useEffect, useRef, useState } from "react";
import { formatINR, Persona, PrismCategory } from "@/lib/types";

interface SavingsReceiptModalProps {
  open: boolean;
  onClose: () => void;
  item: string;
  price: number;
  impulseScore: number;
  persona: Persona;
  verdict: string;
  topCategory?: PrismCategory;
}

const CANVAS_WIDTH = 1080;
const CANVAS_HEIGHT = 1350;
const SYSTEM_FONT =
  'system-ui, -apple-system, "Segoe UI", "Nirmala UI", "Noto Sans Devanagari", "Noto Sans Tamil", "Noto Sans Malayalam", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Bengali", "Noto Sans Gujarati", "Noto Sans Gurmukhi", "Noto Sans Oriya", sans-serif';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const words = normalized.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        lines[maxLines - 1] = truncateToWidth(
          ctx,
          `${lines[maxLines - 1]}…`,
          maxWidth
        );
        return lines;
      }
      current = "";
    }

    if (ctx.measureText(word).width <= maxWidth) {
      current = word;
    } else {
      let chunk = "";
      for (const ch of Array.from(word)) {
        const next = chunk + ch;
        if (ctx.measureText(next).width > maxWidth && chunk) {
          lines.push(chunk);
          if (lines.length === maxLines) {
            lines[maxLines - 1] = truncateToWidth(
              ctx,
              `${lines[maxLines - 1]}…`,
              maxWidth
            );
            return lines;
          }
          chunk = ch;
        } else {
          chunk = next;
        }
      }
      current = chunk;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  return lines;
}

function truncateToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1) {
    chars.pop();
    const candidate = `${chars.join("").trimEnd()}…`;
    if (ctx.measureText(candidate).width <= maxWidth) return candidate;
  }
  return "…";
}

function drawDashedDivider(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color = "#d4d4d8"
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function buildReceiptPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  toothWidth: number,
  toothDepth: number
) {
  const teeth = Math.floor(width / toothWidth);
  const actualTooth = width / teeth;

  ctx.beginPath();
  ctx.moveTo(x, y + toothDepth);
  for (let i = 0; i < teeth; i += 1) {
    const startX = x + i * actualTooth;
    ctx.lineTo(startX + actualTooth / 2, y);
    ctx.lineTo(startX + actualTooth, y + toothDepth);
  }
  ctx.lineTo(x + width, y + height - toothDepth);
  for (let i = teeth; i > 0; i -= 1) {
    const startX = x + i * actualTooth;
    ctx.lineTo(startX - actualTooth / 2, y + height);
    ctx.lineTo(startX - actualTooth, y + height - toothDepth);
  }
  ctx.closePath();
}

function readAccentColor(): string {
  if (typeof window === "undefined") return "#059669";
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--accent")
    .trim();
  return value || "#059669";
}

function buildFileSlug(item: string): string {
  const cleaned = item
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return cleaned || "saved-item";
}

function renderSavingsReceipt(
  canvas: HTMLCanvasElement,
  {
    item,
    price,
    impulseScore,
    persona,
    verdict,
    topCategory,
  }: Omit<SavingsReceiptModalProps, "open" | "onClose">
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas rendering isn't available in this browser.");
  }

  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const accent = readAccentColor();
  const safePrice = Number.isFinite(price) && price > 0 ? Math.round(price) : 0;
  const sipValue = Math.round(safePrice * Math.pow(1.12, 10));
  const personaLabel =
    persona === "parent" ? "Strict Desi Parent" : "Practical Friend";
  const formattedDate = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date());

  // Outer canvas backdrop
  const bgGradient = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  bgGradient.addColorStop(0, "#111318");
  bgGradient.addColorStop(1, "#1e222d");
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Subtle decorative glow behind the receipt
  const glow = ctx.createRadialGradient(
    CANVAS_WIDTH / 2,
    260,
    80,
    CANVAS_WIDTH / 2,
    260,
    560
  );
  glow.addColorStop(0, "rgba(255, 255, 255, 0.08)");
  glow.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Thermal receipt card geometry
  const cardX = 84;
  const cardY = 64;
  const cardW = CANVAS_WIDTH - cardX * 2;
  const cardH = CANVAS_HEIGHT - cardY * 2;
  const padX = cardX + 64;
  const contentW = cardW - 128;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 20;
  buildReceiptPath(ctx, cardX, cardY, cardW, cardH, 28, 16);
  ctx.fillStyle = "#fbfaf7";
  ctx.fill();
  ctx.restore();

  // Subtle paper border
  ctx.save();
  buildReceiptPath(ctx, cardX, cardY, cardW, cardH, 28, 16);
  ctx.strokeStyle = "#e4e4e7";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Top accent bar inside receipt
  ctx.fillStyle = accent;
  ctx.fillRect(cardX + 18, cardY + 34, cardW - 36, 10);

  // Header
  let y = cardY + 104;
  ctx.textAlign = "center";
  ctx.fillStyle = accent;
  ctx.font = `700 22px ${SYSTEM_FONT}`;
  ctx.fillText("IMPULSE-BUY BOUNCER · VERIFIED SAVE", CANVAS_WIDTH / 2, y);

  y += 38;
  ctx.fillStyle = "#52525b";
  ctx.font = `500 22px ${SYSTEM_FONT}`;
  ctx.fillText(formattedDate, CANVAS_WIDTH / 2, y);

  y += 34;
  drawDashedDivider(ctx, padX, cardX + cardW - 64, y);

  // Amount Saved Hero
  y += 58;
  ctx.fillStyle = "#71717a";
  ctx.font = `700 20px ${SYSTEM_FONT}`;
  ctx.fillText("I WALKED AWAY & SAVED", CANVAS_WIDTH / 2, y);

  y += 96;
  ctx.fillStyle = "#18181b";
  ctx.font = `800 96px ${SYSTEM_FONT}`;
  ctx.fillText(formatINR(safePrice), CANVAS_WIDTH / 2, y);

  // Item name
  y += 52;
  ctx.fillStyle = "#27272a";
  ctx.font = `600 32px ${SYSTEM_FONT}`;
  const itemLines = wrapText(ctx, item || "Impulse Cart Item", contentW, 2);
  for (const line of itemLines) {
    ctx.fillText(line, CANVAS_WIDTH / 2, y);
    y += 42;
  }

  y += 12;
  drawDashedDivider(ctx, padX, cardX + cardW - 64, y);

  // Metadata rows (Impulse Score, Persona, optional Top Category)
  y += 50;
  ctx.textAlign = "left";
  const drawMetaRow = (label: string, value: string, valueColor = "#18181b") => {
    ctx.fillStyle = "#71717a";
    ctx.font = `600 24px ${SYSTEM_FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(label, padX, y);

    ctx.fillStyle = valueColor;
    ctx.font = `700 25px ${SYSTEM_FONT}`;
    ctx.textAlign = "right";
    ctx.fillText(value, cardX + cardW - 64, y);
    y += 48;
  };

  const scoreColor =
    impulseScore >= 4 ? "#be123c" : impulseScore === 3 ? "#b45309" : "#047857";
  drawMetaRow("IMPULSE SCORE", `${impulseScore} / 5`, scoreColor);
  drawMetaRow("PERSONA", personaLabel);
  if (topCategory) {
    drawMetaRow("VERDICT TYPE", topCategory);
  }

  y -= 8;
  drawDashedDivider(ctx, padX, cardX + cardW - 64, y);

  // Quote box with Bouncer verdict
  const quoteBoxY = y + 34;
  const quoteBoxH = 264;
  ctx.save();
  drawRoundedRect(ctx, padX, quoteBoxY, contentW, quoteBoxH, 20);
  ctx.fillStyle = "#f4f4f5";
  ctx.fill();
  ctx.strokeStyle = "#e4e4e7";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = accent;
  ctx.font = `700 18px ${SYSTEM_FONT}`;
  ctx.fillText(`${personaLabel.toUpperCase()} SAYS`, padX + 30, quoteBoxY + 42);

  ctx.fillStyle = "#18181b";
  ctx.font = `500 28px ${SYSTEM_FONT}`;
  const quoteText = `“${verdict.trim()}”`;
  const quoteLines = wrapText(ctx, quoteText, contentW - 60, 5);
  let quoteY = quoteBoxY + 86;
  for (const line of quoteLines) {
    ctx.fillText(line, padX + 30, quoteY);
    quoteY += 39;
  }

  // Highlight box: 10-Yr Nifty 50 SIP
  const sipBoxY = quoteBoxY + quoteBoxH + 34;
  const sipBoxH = 148;
  ctx.save();
  drawRoundedRect(ctx, padX, sipBoxY, contentW, sipBoxH, 22);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.restore();

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  ctx.font = `600 22px ${SYSTEM_FONT}`;
  ctx.fillText("COMPOUNDING REALITY CHECK", CANVAS_WIDTH / 2, sipBoxY + 46);

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 34px ${SYSTEM_FONT}`;
  ctx.fillText(
    `10-Yr Nifty 50 SIP (12% p.a.) → ${formatINR(sipValue)}`,
    CANVAS_WIDTH / 2,
    sipBoxY + 102
  );

  // Subtle decorative thermal barcode
  const barcodeY = cardY + cardH - 156;
  const barcodePattern = [
    3, 2, 5, 2, 2, 4, 1, 3, 2, 6, 2, 3, 1, 4, 2, 2, 5, 3, 1, 2, 4, 2, 3, 5, 2,
    1, 3, 4, 2, 2, 6, 1, 3, 2, 4, 2, 3, 2, 5, 1,
  ];
  const barGap = 4;
  const totalBarWidth = barcodePattern.reduce(
    (sum, width) => sum + width + barGap,
    -barGap
  );
  let barX = (CANVAS_WIDTH - totalBarWidth) / 2;
  ctx.fillStyle = "#27272a";
  for (let i = 0; i < barcodePattern.length; i += 1) {
    const w = barcodePattern[i];
    if (i % 2 === 0 || w >= 4) {
      ctx.fillRect(barX, barcodeY, w, 46);
    }
    barX += w + barGap;
  }

  // Footer
  ctx.textAlign = "center";
  ctx.fillStyle = "#52525b";
  ctx.font = `600 22px ${SYSTEM_FONT}`;
  ctx.fillText(
    "Powered by Sarvam AI · servam-ai-hackathon-nu.vercel.app",
    CANVAS_WIDTH / 2,
    cardY + cardH - 68
  );
}

export function SavingsReceiptModal({
  open,
  onClose,
  item,
  price,
  impulseScore,
  persona,
  verdict,
  topCategory,
}: SavingsReceiptModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setDownloaded(false);
      setRenderError(null);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      setRenderError(null);
      renderSavingsReceipt(canvas, {
        item,
        price,
        impulseScore,
        persona,
        verdict,
        topCategory,
      });
    } catch (err) {
      setRenderError(
        err instanceof Error
          ? err.message
          : "Couldn't generate the savings receipt."
      );
    }
  }, [open, item, price, impulseScore, persona, verdict, topCategory]);

  if (!open) return null;

  const triggerDownload = (url: string) => {
    const link = document.createElement("a");
    link.href = url;
    link.download = `impulse-save-${buildFileSlug(item)}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2500);
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas || isDownloading) return;

    setIsDownloading(true);
    setRenderError(null);
    try {
      if (typeof canvas.toBlob === "function") {
        canvas.toBlob((blob) => {
          try {
            if (!blob) {
              triggerDownload(canvas.toDataURL("image/png"));
              return;
            }
            const objectUrl = URL.createObjectURL(blob);
            triggerDownload(objectUrl);
            setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
          } catch {
            setRenderError("Couldn't export the PNG. Please try again.");
          } finally {
            setIsDownloading(false);
          }
        }, "image/png");
      } else {
        triggerDownload(canvas.toDataURL("image/png"));
        setIsDownloading(false);
      }
    } catch {
      setRenderError("Couldn't export the PNG. Please try again.");
      setIsDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="savings-receipt-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700/80 dark:bg-[#151820]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200/80 px-4 py-3.5 sm:px-5 dark:border-zinc-800">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
              Verified Save · 1080×1350 PNG
            </p>
            <h2
              id="savings-receipt-title"
              className="text-base font-bold text-zinc-900 dark:text-zinc-100"
            >
              Savings Receipt Preview
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Savings Receipt"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Canvas Preview */}
        <div className="overflow-y-auto px-4 py-4 sm:px-5">
          {renderError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-center text-xs text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200">
              {renderError}
            </div>
          ) : (
            <div className="mx-auto w-full max-w-[330px] overflow-hidden rounded-xl border border-zinc-200/80 shadow-md dark:border-zinc-700/80">
              <canvas
                ref={canvasRef}
                className="block h-auto w-full"
                aria-label={`Savings receipt preview for ${item}, saving ${formatINR(price)}`}
              />
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-2.5 border-t border-zinc-200/80 px-4 py-3.5 sm:px-5 dark:border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Close
          </button>
          <button
            type="button"
            disabled={isDownloading || Boolean(renderError)}
            onClick={handleDownloadPng}
            className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-60"
          >
            {isDownloading ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                <span>Preparing PNG…</span>
              </>
            ) : downloaded ? (
              <>
                <svg
                  className="h-4 w-4"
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
                <span>Downloaded!</span>
              </>
            ) : (
              <>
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
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" x2="12" y1="15" y2="3" />
                </svg>
                <span>Download PNG</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
