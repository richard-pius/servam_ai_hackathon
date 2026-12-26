"use client";

import {
  LANGUAGE_OPTIONS,
  Language,
  PERSONA_OPTIONS,
  Persona,
} from "@/lib/types";

interface ControlsBarProps {
  language: Language;
  onLanguageChange: (language: Language) => void;
  persona: Persona;
  onPersonaChange: (persona: Persona) => void;
  disabled?: boolean;
}

export function ControlsBar({
  language,
  onLanguageChange,
  persona,
  onPersonaChange,
  disabled = false,
}: ControlsBarProps) {
  const displayOrder: readonly Language[] = [
    "en",
    "hinglish",
    "hi",
    "ml",
    "ta",
    "te",
    "kn",
    "bn",
    "mr",
    "gu",
    "pa",
    "od",
  ];
  const orderedOptions = displayOrder
    .map((id) => LANGUAGE_OPTIONS.find((opt) => opt.id === id))
    .filter((opt): opt is (typeof LANGUAGE_OPTIONS)[number] => Boolean(opt));

  return (
    <section className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="mb-3 text-sm font-semibold tracking-tight text-zinc-900">
        3. Language &amp; Bouncer Persona
      </h2>

      {/* Language selector */}
      <div className="mb-4">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-600">
            Verdict Language
          </span>
          <span className="text-[11px] text-zinc-400">
            10 Indian languages + English &amp; Hinglish
          </span>
        </div>
        <div
          className="flex flex-wrap gap-1.5"
          role="radiogroup"
          aria-label="Verdict language"
        >
          {orderedOptions.map((opt) => {
            const active = language === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled}
                onClick={() => onLanguageChange(opt.id)}
                className={`inline-flex min-h-[34px] max-w-full items-center rounded-full px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 sm:px-3 sm:py-1.5 sm:text-xs ${
                  active
                    ? "bg-zinc-900 text-white shadow-xs"
                    : "border border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100"
                }`}
              >
                <span>{opt.label}</span>
                {opt.nativeLabel !== opt.label && (
                  <span
                    className={
                      active ? "ml-1 text-zinc-300" : "ml-1 text-zinc-400"
                    }
                  >
                    ({opt.nativeLabel})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Persona toggle */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-zinc-600">
          Who stops you?
        </span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Bouncer persona">
          {PERSONA_OPTIONS.map((opt) => {
            const active = persona === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled}
                onClick={() => onPersonaChange(opt.id)}
                className={`flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition disabled:opacity-50 ${
                  active
                    ? "border-zinc-900 bg-zinc-900 text-white shadow-xs"
                    : "border-zinc-200 bg-zinc-50/70 text-zinc-800 hover:border-zinc-300 hover:bg-zinc-100/70"
                }`}
              >
                <span className="text-xs font-semibold">{opt.label}</span>
                <span
                  className={`mt-0.5 text-[11px] ${
                    active ? "text-zinc-300" : "text-zinc-500"
                  }`}
                >
                  {opt.tagline}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
