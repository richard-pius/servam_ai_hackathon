import { capVerdict } from "@/lib/samples";
import { getSarvamTtsLang, Language } from "@/lib/types";
import { SarvamApiError, sarvamFetch } from "./client";

interface VoiceCreateResponse {
  voice_id?: string;
  reference_text?: string;
  data?: {
    voice_id?: string;
    reference_text?: string;
  };
}

interface VoiceCloneSpeakResponse {
  audios?: string[];
}

export interface CreateClonedVoiceResult {
  voiceId: string;
  referenceText: string;
}

export interface SpeakClonedVoiceResult {
  audioBase64: string;
  mimeType: string;
}

const SUPPORTED_VOICE_CLONE_LANGS = new Set([
  "en-IN",
  "hi-IN",
  "ml-IN",
  "ta-IN",
  "te-IN",
  "kn-IN",
  "bn-IN",
  "mr-IN",
  "gu-IN",
  "pa-IN",
  "od-IN",
]);

function normalizeLanguageCode(input: string): string {
  const trimmed = input.trim();
  if (SUPPORTED_VOICE_CLONE_LANGS.has(trimmed)) return trimmed;
  return getSarvamTtsLang(trimmed as Language);
}

export async function createClonedVoice(params: {
  file: File;
  name: string;
  language: string;
}): Promise<CreateClonedVoiceResult> {
  const safeName = params.name.trim().slice(0, 60) || "My Bouncer Voice";
  const mappedLang = normalizeLanguageCode(params.language);
  const languageCode = SUPPORTED_VOICE_CLONE_LANGS.has(mappedLang)
    ? mappedLang
    : "en-IN";

  const formData = new FormData();
  const filename = params.file.name || "reference.webm";
  formData.append("file", params.file, filename);
  formData.append("name", safeName);
  formData.append("language", languageCode);
  formData.append("remove_background_noise", "true");

  const response = await sarvamFetch(
    "/voices/create",
    {
      method: "POST",
      body: formData,
    },
    { step: "Voice Clone Create", timeoutMs: 45_000 }
  );

  const raw = (await response.json()) as VoiceCreateResponse;
  const voiceId = (raw.data?.voice_id ?? raw.voice_id ?? "").trim();
  const referenceText = (
    raw.data?.reference_text ??
    raw.reference_text ??
    ""
  ).trim();

  if (!voiceId) {
    throw new SarvamApiError(
      "Voice Clone Create",
      "Sarvam did not return a voice_id for the uploaded clip.",
      502
    );
  }

  return { voiceId, referenceText };
}

export async function speakWithClonedVoice(params: {
  voiceId: string;
  text: string;
  languageCode?: string;
}): Promise<SpeakClonedVoiceResult> {
  const voiceId = params.voiceId.trim();
  if (!voiceId) {
    throw new SarvamApiError(
      "Voice Clone Speak",
      "Missing cloned voice_id.",
      400
    );
  }

  // Strictly enforce the 250-character verdict credit cap.
  const cappedText = capVerdict(params.text);
  if (!cappedText) {
    throw new SarvamApiError(
      "Voice Clone Speak",
      "Cannot synthesize empty verdict text.",
      400
    );
  }

  const payload: Record<string, unknown> = {
    voice_id: voiceId,
    text: cappedText,
  };

  if (params.languageCode) {
    const normalized = normalizeLanguageCode(params.languageCode);
    if (SUPPORTED_VOICE_CLONE_LANGS.has(normalized)) {
      payload.language_code = normalized;
    }
  }

  const response = await sarvamFetch(
    "/voices/clone",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    { step: "Voice Clone Speak", timeoutMs: 45_000 }
  );

  const data = (await response.json()) as VoiceCloneSpeakResponse;
  const audioBase64 = data.audios?.[0];

  if (!audioBase64 || typeof audioBase64 !== "string") {
    throw new SarvamApiError(
      "Voice Clone Speak",
      "Sarvam Voice Clone did not return any audio data.",
      502
    );
  }

  const trimmedBase64 = audioBase64.trim();
  const mimeType = trimmedBase64.startsWith("UklGR") ? "audio/wav" : "audio/mpeg";

  return {
    audioBase64: trimmedBase64,
    mimeType,
  };
}
