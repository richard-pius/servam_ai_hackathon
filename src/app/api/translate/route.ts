import { NextRequest, NextResponse } from "next/server";
import { checkLiveRateLimit, getClientIp } from "@/lib/rateLimit";
import { buildMockTranslation } from "@/lib/samples";
import { synthesizeSpeech } from "@/lib/sarvam/bulbul";
import { getSarvamApiKey, SarvamApiError } from "@/lib/sarvam/client";
import { translateText } from "@/lib/sarvam/mayura";
import { getSarvamTranslateLang, isLanguage, Language } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Could not read translation request. Please try again." },
      { status: 400 }
    );
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  const rawTarget = body.targetLanguage;
  const rawSource = body.sourceLanguage;

  if (!text) {
    return NextResponse.json(
      { error: "Nothing to translate." },
      { status: 400 }
    );
  }

  if (text.length > 500) {
    return NextResponse.json(
      { error: "Text is too long to translate." },
      { status: 400 }
    );
  }

  if (!isLanguage(rawTarget)) {
    return NextResponse.json(
      { error: "Please choose a supported target language." },
      { status: 400 }
    );
  }

  const targetLanguage: Language = rawTarget;
  const sourceLanguageCode = isLanguage(rawSource)
    ? getSarvamTranslateLang(rawSource)
    : "auto";
  const targetLanguageCode = getSarvamTranslateLang(targetLanguage);

  const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";
  if (mockMode) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    return NextResponse.json(
      {
        translatedText: buildMockTranslation(text, targetLanguage),
        targetLanguage,
        targetLanguageCode,
        audioBase64: null,
        audioMimeType: null,
      },
      { status: 200 }
    );
  }

  try {
    getSarvamApiKey();
  } catch (err) {
    console.error("[/api/translate]", {
      stage: "config",
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Translation is temporarily unavailable. Please try again shortly." },
      { status: 500 }
    );
  }

  const limit = checkLiveRateLimit(getClientIp(req.headers), Date.now(), {
    bucket: "translate",
    cooldownMs: 3_000,
    hourlyLimit: 30,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { error: limit.reason ?? "Please wait a moment before translating again." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  try {
    const result = await translateText({
      input: text,
      sourceLanguageCode,
      targetLanguageCode,
      mode: "modern-colloquial",
    });

    let audioBase64: string | null = null;
    let audioMimeType: string | null = null;
    try {
      const tts = await synthesizeSpeech(result.translatedText, targetLanguage);
      audioBase64 = tts.audioBase64;
      audioMimeType = tts.mimeType;
    } catch (ttsErr) {
      if (ttsErr instanceof SarvamApiError) {
        console.error("[/api/translate]", {
          stage: ttsErr.step,
          status: ttsErr.status,
          message: ttsErr.userMessage,
        });
      } else {
        console.error("[/api/translate]", {
          stage: "Bulbul TTS",
          message: ttsErr instanceof Error ? ttsErr.message : String(ttsErr),
        });
      }
    }

    return NextResponse.json(
      {
        translatedText: result.translatedText,
        targetLanguage,
        targetLanguageCode,
        audioBase64,
        audioMimeType,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SarvamApiError) {
      console.error("[/api/translate]", {
        stage: err.step,
        status: err.status,
        message: err.userMessage,
      });
    } else {
      console.error("[/api/translate]", {
        stage: "Mayura Translate",
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const status = err instanceof SarvamApiError ? err.status : 502;
    const message =
      status === 429
        ? "Too many translation requests right now — please wait a few seconds."
        : status === 504
          ? "Translation timed out — please try again."
          : "Couldn't translate the verdict right now. Please try again.";

    return NextResponse.json({ error: message }, { status });
  }
}
