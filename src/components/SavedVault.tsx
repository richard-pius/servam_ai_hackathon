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

  const totalSaved = entries.reduce((sum, entry) => sum + entry.price, 0);

  return (
    <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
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
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
              Saved Vault
            </p>
            <p className="text-lg font-extrabold leading-tight text-emerald-950">
              {formatINR(totalSaved)}{" "}
              <span className="text-xs font-medium text-emerald-800/80">
                across {entries.length} {entries.length === 1 ? "win" : "wins"}
              </span>
            </p>
          </div>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100/70"
          >
            {expanded ? "Hide history" : "View history"}
          </button>
        )}
      </div>

      {expanded && entries.length > 0 && (
        <div className="mt-3 border-t border-emerald-200/70 pt-3">
          <ul className="space-y-2">
            {entries.map((entry) => (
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
          <button
            type="button"
            onClick={onClearAll}
            className="mt-2.5 text-[11px] font-medium text-emerald-800/80 underline-offset-2 hover:underline"
          >
            Clear vault
          </button>
        </div>
      )}
    </div>
  );
}
