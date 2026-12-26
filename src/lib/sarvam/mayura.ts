import { SarvamApiError, sarvamFetch } from "./client";

interface MayuraResponse {
  translated_text?: string;
  source_language_code?: string;
}

export interface MayuraResult {
  translatedText: string;
  sourceLanguageCode: string | null;
}

const MAYURA_MAX_INPUT_CHARS = 1000;

export function hasNonAsciiScript(text: string): boolean {
  return /[^\x00-\x7F]/.test(text);
}

export async function translateText(params: {
  input: string;
  sourceLanguageCode?: string;
  targetLanguageCode: string;
  mode?: "formal" | "modern-colloquial" | "classic-colloquial" | "code-mixed";
  outputScript?: "roman" | "fully-native" | "spoken-form-in-native";
}): Promise<MayuraResult> {
  const cleanedInput = params.input.trim().slice(0, MAYURA_MAX_INPUT_CHARS);
  if (!cleanedInput) {
    throw new SarvamApiError(
      "Mayura Translate",
      "Cannot translate empty text.",
      400
    );
  }

  const payload: Record<string, string> = {
    input: cleanedInput,
    source_language_code: params.sourceLanguageCode ?? "auto",
    target_language_code: params.targetLanguageCode,
    model: "mayura:v1",
    mode: params.mode ?? "modern-colloquial",
  };

  if (params.outputScript) {
    payload.output_script = params.outputScript;
  }

  const response = await sarvamFetch(
    "/translate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    { step: "Mayura Translate", timeoutMs: 15_000 }
  );

  const data = (await response.json()) as MayuraResponse;
  const translatedText = data.translated_text?.trim() ?? "";

  if (!translatedText) {
    throw new SarvamApiError(
      "Mayura Translate",
      "Mayura did not return translated text.",
      502
    );
  }

  return {
    translatedText,
    sourceLanguageCode: data.source_language_code ?? null,
  };
}
