export type Language =
  | "en"
  | "hi"
  | "hinglish"
  | "ml"
  | "ta"
  | "te"
  | "kn"
  | "bn"
  | "mr"
  | "gu"
  | "pa"
  | "od";

export type Persona = "parent" | "friend";

export type PrismCategory =
  | "Genuine Need"
  | "Late-Night Craving"
  | "Pure FOMO"
  | "Budget Safe";

export const PRISM_CATEGORIES: readonly PrismCategory[] = [
  "Genuine Need",
  "Late-Night Craving",
  "Pure FOMO",
  "Budget Safe",
] as const;

export const TTS_MAX_CHARS = 250;

export const MAX_RECORDING_SECONDS = 15;

export interface LanguageOption {
  id: Language;
  label: string;
  nativeLabel: string;
  bcp47: string;
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { id: "en", label: "English", nativeLabel: "English", bcp47: "en-IN" },
  { id: "hi", label: "Hindi", nativeLabel: "हिन्दी", bcp47: "hi-IN" },
  { id: "hinglish", label: "Hinglish", nativeLabel: "Hinglish", bcp47: "en-IN" },
  { id: "ml", label: "Malayalam", nativeLabel: "മലയാളം", bcp47: "ml-IN" },
  { id: "ta", label: "Tamil", nativeLabel: "தமிழ்", bcp47: "ta-IN" },
  { id: "te", label: "Telugu", nativeLabel: "తెలుగు", bcp47: "te-IN" },
  { id: "kn", label: "Kannada", nativeLabel: "ಕನ್ನಡ", bcp47: "kn-IN" },
  { id: "bn", label: "Bengali", nativeLabel: "বাংলা", bcp47: "bn-IN" },
  { id: "mr", label: "Marathi", nativeLabel: "मराठी", bcp47: "mr-IN" },
  { id: "gu", label: "Gujarati", nativeLabel: "ગુજરાતી", bcp47: "gu-IN" },
  { id: "pa", label: "Punjabi", nativeLabel: "ਪੰਜਾਬੀ", bcp47: "pa-IN" },
  { id: "od", label: "Odia", nativeLabel: "ଓଡ଼ିଆ", bcp47: "od-IN" },
] as const;

export const QUICK_LANGUAGE_IDS: readonly Language[] = [
  "en",
  "hi",
  "hinglish",
  "ml",
  "ta",
] as const;

export const TRANSLATE_TARGET_OPTIONS: readonly LanguageOption[] =
  LANGUAGE_OPTIONS.filter((opt) => opt.id !== "hinglish");

export interface PersonaOption {
  id: Persona;
  label: string;
  tagline: string;
}

export const PERSONA_OPTIONS: readonly PersonaOption[] = [
  {
    id: "parent",
    label: "Strict Desi Parent",
    tagline: "Guilt, SIPs & ghar ka khana",
  },
  {
    id: "friend",
    label: "Practical Friend",
    tagline: "Gentle reality check, zero shame",
  },
] as const;

export interface EvaluateResponse {
  mode: "mock" | "live";
  extractedItem: string;
  extractedPrice: number;
  source: "screenshot" | "manual" | "sample";
  transcriptEn: string;
  detectedLanguage?: string | null;
  probabilities: Record<PrismCategory, number>;
  topCategory: PrismCategory;
  impulseScore: 1 | 2 | 3 | 4 | 5;
  verdict: string;
  language: Language;
  persona: Persona;
  audioBase64: string | null;
  audioMimeType?: string | null;
  warnings?: string[];
}

export interface VaultEntry {
  id: string;
  item: string;
  price: number;
  category: PrismCategory;
  impulseScore: number;
  savedAt: string;
}

export interface CooldownEntry {
  id: string;
  item: string;
  price: number;
  category: PrismCategory;
  impulseScore: number;
  parkedAt: string;
  unlockAt: string;
}

export interface ClonedVoice {
  voiceId: string;
  name: string;
  language: Language;
  referenceText: string;
  createdAt: string;
}

export const INDIC_SCRIPT_LANGUAGES: readonly Language[] = [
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
] as const;

export function isIndicScriptLanguage(language: Language): boolean {
  return INDIC_SCRIPT_LANGUAGES.includes(language);
}

export function isLanguage(value: unknown): value is Language {
  return (
    typeof value === "string" &&
    LANGUAGE_OPTIONS.some((opt) => opt.id === value)
  );
}

export function isPersona(value: unknown): value is Persona {
  return value === "parent" || value === "friend";
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? Math.max(0, amount) : 0);
}

export function getLanguageBcp47(language: Language): string {
  return LANGUAGE_OPTIONS.find((opt) => opt.id === language)?.bcp47 ?? "en-IN";
}

export function getSarvamTtsLang(language: Language): string {
  if (language === "hinglish") return "hi-IN";
  return getLanguageBcp47(language);
}

export function getSarvamTranslateLang(language: Language): string {
  if (language === "hinglish") return "hi-IN";
  return getLanguageBcp47(language);
}
