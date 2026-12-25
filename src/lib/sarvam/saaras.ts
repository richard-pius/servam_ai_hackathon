import { SarvamApiError, sarvamFetch } from "./client";

interface SaarasResponse {
  transcript?: string;
  language_code?: string | null;
}

export interface SaarasResult {
  transcriptEn: string;
  detectedLanguage: string | null;
}

const MIME_TO_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "mp4",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
};

const EXT_TO_MIME: Record<string, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  mp4: "audio/mp4",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
};

export async function translatePitchAudio(audio: File): Promise<SaarasResult> {
  // Strip ";codecs=opus" etc. that can cause multipart MIME rejections on /speech-to-text.
  const rawBaseMime = (audio.type || "").split(";")[0].trim().toLowerCase();
  const filenameExt = audio.name?.split(".").pop()?.toLowerCase() ?? "";

  let cleanMime = rawBaseMime;
  if (cleanMime === "video/webm") cleanMime = "audio/webm";
  if (!(cleanMime in MIME_TO_EXT)) {
    cleanMime = EXT_TO_MIME[filenameExt] ?? "audio/webm";
  }
  const ext = MIME_TO_EXT[cleanMime] ?? "webm";

  const bytes = await audio.arrayBuffer();
  if (bytes.byteLength === 0) {
    throw new SarvamApiError(
      "Saaras STT",
      "Recorded audio clip was empty. Please record again.",
      400
    );
  }

  const cleanBlob = new Blob([bytes], { type: cleanMime });

  const formData = new FormData();
  formData.append("file", cleanBlob, `pitch.${ext}`);
  formData.append("model", "saaras:v4");
  formData.append("mode", "translate");

  const response = await sarvamFetch(
    "/speech-to-text",
    {
      method: "POST",
      body: formData,
    },
    { step: "Saaras STT", timeoutMs: 20_000 }
  );

  const data = (await response.json()) as SaarasResponse;
  const transcriptEn = data.transcript?.trim() ?? "";

  if (!transcriptEn) {
    throw new SarvamApiError(
      "Saaras STT",
      "Could not detect clear speech in the recorded pitch.",
      422
    );
  }

  return {
    transcriptEn,
    detectedLanguage: data.language_code ?? null,
  };
}
