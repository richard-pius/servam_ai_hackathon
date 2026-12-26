"use client";

import { useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";
export type AccentTheme = "mint" | "saffron" | "indigo" | "rose";

const THEME_STORAGE_KEY = "impulse_bouncer_theme_v1";

const ACCENT_OPTIONS: ReadonlyArray<{
  id: AccentTheme;
  label: string;
  swatch: string;
}> = [
  { id: "mint", label: "Mint Vault", swatch: "#059669" },
  { id: "saffron", label: "Saffron Chai", swatch: "#d97706" },
  { id: "indigo", label: "Royal Indigo", swatch: "#4f46e5" },
  { id: "rose", label: "Rose Berry", swatch: "#e11d48" },
];

function isAccent(val: unknown): val is AccentTheme {
  return val === "mint" || val === "saffron" || val === "indigo" || val === "rose";
}

function applyTheme(mode: ThemeMode, accent: AccentTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = mode;
  document.documentElement.dataset.accent = accent;
  try {
    window.localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({ mode, accent })
    );
  } catch {
    // Ignore storage quota errors.
  }
}

export function ThemeControls() {
  const [mode, setMode] = useState<ThemeMode>("light");
  const [accent, setAccent] = useState<AccentTheme>("mint");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const htmlMode =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const rawAccent = document.documentElement.dataset.accent;
    const htmlAccent = isAccent(rawAccent) ? rawAccent : "mint";
    setMode(htmlMode);
    setAccent(htmlAccent);
    setMounted(true);
  }, []);

  const toggleMode = () => {
    const next: ThemeMode = mode === "dark" ? "light" : "dark";
    setMode(next);
    applyTheme(next, accent);
  };

  const selectAccent = (next: AccentTheme) => {
    setAccent(next);
    applyTheme(mode, next);
  };

  return (
    <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/90 bg-white/90 p-1 shadow-xs dark:border-zinc-700/80 dark:bg-zinc-900/90">
      {/* 4-dot accent picker */}
      <div
        className="flex items-center gap-0.5 px-1"
        role="group"
        aria-label="Color theme"
      >
        {ACCENT_OPTIONS.map((opt) => {
          const active = mounted && accent === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => selectAccent(opt.id)}
              aria-label={`${opt.label} color theme`}
              aria-pressed={active}
              title={opt.label}
              className="flex h-7 w-7 items-center justify-center rounded-full transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:hover:bg-zinc-800"
            >
              <span
                className={`h-3.5 w-3.5 rounded-full transition-transform ${
                  active
                    ? "scale-110 ring-2 ring-zinc-900 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-zinc-900"
                    : "opacity-80 hover:opacity-100"
                }`}
                style={{ backgroundColor: opt.swatch }}
              />
            </button>
          );
        })}
      </div>

      <span className="h-4 w-px bg-zinc-200 dark:bg-zinc-700" aria-hidden="true" />

      {/* Light / Dark toggle */}
      <button
        type="button"
        onClick={toggleMode}
        aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        title={mode === "dark" ? "Light mode" : "Dark mode"}
        className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-700 transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:text-zinc-200 dark:hover:bg-zinc-800"
      >
        {mounted && mode === "dark" ? (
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
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2" />
            <path d="M12 20v2" />
            <path d="m4.93 4.93 1.41 1.41" />
            <path d="m17.66 17.66 1.41 1.41" />
            <path d="M2 12h2" />
            <path d="M20 12h2" />
            <path d="m6.34 17.66-1.41 1.41" />
            <path d="m19.07 4.93-1.41 1.41" />
          </svg>
        ) : (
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
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
          </svg>
        )}
      </button>
    </div>
  );
}
