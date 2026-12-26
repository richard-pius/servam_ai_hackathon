import { capVerdict } from "@/lib/samples";
import { getSarvamTtsLang, Language } from "@/lib/types";
import { SarvamApiError, sarvamFetch } from "./client";

interface BulbulResponse {
  audios?: string[];
}

export interface BulbulResult {
  audioBase64: string;
  mimeType: string;
}

const BULBUL_SUPPORTED_LANGS = new Set([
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

export async function synthesizeSpeech(
  text: string,
  language: Language
): Promise<BulbulResult> {
  // Strictly enforce the 250-character Bulbul v4 Flash credit cap.
  const cappedText = capVerdict(text);
  if (!cappedText) {
    throw new SarvamApiError("Bulbul TTS", "Cannot synthesize empty verdict text.", 400);
  }

  const mappedLang = getSarvamTtsLang(language);
  const languageCode = BULBUL_SUPPORTED_LANGS.has(mappedLang) ? mappedLang : "en-IN";
  const overrideSpeaker = process.env.SARVAM_TTS_SPEAKER?.trim();

  const payload: Record<string, unknown> = {
    text: cappedText,
    language_code: languageCode,
    model: "bulbul:v4-flash",
    output_audio_codec: "mp3",
    enable_preprocessing: true,
    pace: 1.0,
  };

  if (overrideSpeaker) {
    payload.speaker = overrideSpeaker;
  }

  const response = await sarvamFetch(
    "/text-to-speech",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    { step: "Bulbul TTS", timeoutMs: 20_000 }
  );

  const data = (await response.json()) as BulbulResponse;
  const audioBase64 = data.audios?.[0];

  if (!audioBase64 || typeof audioBase64 !== "string") {
    throw new SarvamApiError(
      "Bulbul TTS",
      "Bulbul v4 Flash did not return any audio data.",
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
