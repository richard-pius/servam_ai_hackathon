"use client";

import { useState } from "react";
import { formatINR, VaultEntry } from "@/lib/types";

interface SavedVaultProps {
  entries: VaultEntry[];
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

export function SavedVault({ entries, onRemove, onClearAll }: SavedVaultProps) {
  const [expanded, setExpanded] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [copied, setCopied] = useState(false);

  const totalSaved = entries.reduce((sum, entry) => sum + entry.price, 0);
  const sipProjected = Math.round(totalSaved * Math.pow(1.12, 10));
  const recentEntries = entries.slice(0, 5);

  const handleCopySave = async () => {
    if (totalSaved <= 0) return;
    const summary = `I bounced ${formatINR(totalSaved)} in impulse buys across ${entries.length} ${entries.length === 1 ? "win" : "wins"} with Impulse-Buy Bouncer — that grows to ~${formatINR(sipProjected)} in a Nifty 50 SIP (12% p.a., 10 yrs)!`;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summary);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = summary;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "absolute";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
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
              <path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z" />
              <path d="M2 9v1c0 1.1.9 2 2 2h1" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
              Saved Vault
            </p>
            <p className="text-lg font-extrabold leading-tight text-emerald-950">
              {formatINR(totalSaved)}{" "}
              <span className="text-xs font-medium text-emerald-800/80">
                across {entries.length} {entries.length === 1 ? "win" : "wins"}
              </span>
            </p>
            {totalSaved > 0 && (
              <p className="mt-0.5 text-[11px] font-medium text-emerald-800/90">
                If invested in a Nifty 50 SIP (12% p.a., 10 yrs):{" "}
                <span className="font-bold text-emerald-950">
                  {formatINR(sipProjected)}
                </span>
              </p>
            )}
          </div>
        </div>

        {entries.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySave}
              className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                copied
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-100/70"
              }`}
            >
              {copied ? "Copied!" : "Copy My Save"}
            </button>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => {
                setExpanded((prev) => !prev);
                setConfirmingClear(false);
              }}
              className="min-h-[36px] rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100/70"
            >
              {expanded ? "Hide history" : `View history (${Math.min(entries.length, 5)})`}
            </button>
          </div>
        )}
      </div>

      {expanded && entries.length > 0 && (
        <div className="mt-3 border-t border-emerald-200/70 pt-3">
          <ul className="space-y-2">
            {recentEntries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs ring-1 ring-emerald-200/60"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-zinc-900">
                    {entry.item}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {entry.category} · Score {entry.impulseScore}/5
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <span className="font-bold text-emerald-700">
                    +{formatINR(entry.price)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(entry.id)}
                    aria-label={`Remove ${entry.item}`}
                    className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            {entries.length > 5 ? (
              <span className="text-[11px] text-emerald-800/75">
                Showing latest 5 of {entries.length} avoided purchases
              </span>
            ) : (
              <span />
            )}

            {confirmingClear ? (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-rose-700">
                  Clear all saved wins?
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmingClear(false)}
                  className="min-h-[30px] rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmingClear(false);
                    setExpanded(false);
                  }}
                  className="min-h-[30px] rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                >
                  Confirm clear
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingClear(true)}
                className="text-[11px] font-medium text-emerald-800/80 underline-offset-2 hover:text-rose-700 hover:underline"
              >
                Clear Vault
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
