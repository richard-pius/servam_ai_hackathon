"use client";

import { useEffect, useState } from "react";
import { CooldownEntry, formatINR } from "@/lib/types";

interface CooldownJarProps {
  entries: CooldownEntry[];
  onSkipToVault: (entry: CooldownEntry) => void;
  onRemove: (id: string) => void;
}

function formatCountdown(unlockAtIso: string, nowMs: number): {
  label: string;
  ready: boolean;
} {
  const unlockMs = Date.parse(unlockAtIso);
  if (!Number.isFinite(unlockMs)) {
    return { label: "Ready to decide", ready: true };
  }
  const diffMs = unlockMs - nowMs;
  if (diffMs <= 0) {
    return { label: "Ready to decide", ready: true };
  }

  const totalSeconds = Math.floor(diffMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  return { label: `${hh}h ${mm}m ${ss}s left`, ready: false };
}

export function CooldownJar({
  entries,
  onSkipToVault,
  onRemove,
}: CooldownJarProps) {
  const [expanded, setExpanded] = useState(true);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    if (entries.length === 0) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [entries.length]);

  if (entries.length === 0) return null;

  const totalParked = entries.reduce((sum, item) => sum + item.price, 0);

  return (
    <section
      aria-label="48-hour Cooldown Jar"
      className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 dark:border-amber-800/60 dark:bg-amber-950/30"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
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
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              48-Hour Cooldown Jar
            </p>
            <p className="text-base font-extrabold leading-tight text-amber-950 dark:text-amber-50">
              {formatINR(totalParked)}{" "}
              <span className="text-xs font-medium text-amber-800/80 dark:text-amber-200/80">
                parked across {entries.length} {entries.length === 1 ? "item" : "items"}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="min-h-[36px] rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100/70 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-amber-900/40"
        >
          {expanded ? "Hide jar" : `Open jar (${entries.length})`}
        </button>
      </div>

      {expanded && (
        <ul className="mt-3 space-y-2 border-t border-amber-200/70 pt-3 dark:border-amber-800/50">
          {entries.map((entry) => {
            const countdown = formatCountdown(entry.unlockAt, nowMs);
            return (
              <li
                key={entry.id}
                className="flex flex-col gap-2.5 rounded-xl bg-[var(--surface)] px-3 py-2.5 text-xs ring-1 ring-amber-200/70 sm:flex-row sm:items-center sm:justify-between dark:ring-amber-900/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold text-[var(--text)]">
                      {entry.item}
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                        countdown.ready
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                      }`}
                    >
                      {countdown.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {formatINR(entry.price)} · {entry.category} · Score {entry.impulseScore}/5
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSkipToVault(entry)}
                    className="min-h-[34px] rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
                  >
                    Skipped it (+{formatINR(entry.price)} to Vault)
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(entry.id)}
                    aria-label={`Remove ${entry.item} from cooldown jar`}
                    className="min-h-[34px] rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)] transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:border-rose-800 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
