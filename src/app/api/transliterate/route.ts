import { NextRequest, NextResponse } from "next/server";
import { checkLiveRateLimit, getClientIp } from "@/lib/rateLimit";
import { buildMockTransliteration } from "@/lib/samples";
import { getSarvamApiKey, SarvamApiError, sarvamFetch } from "@/lib/sarvam/client";
import { LANGUAGE_OPTIONS, Language } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

interface SarvamTransliterateResponse {
  transliterated_text?: string;
  source_language_code?: string;
}

const SUPPORTED_SOURCE_CODES = new Set([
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

function bcp47ToLanguage(code: string): Language {
  return LANGUAGE_OPTIONS.find((opt) => opt.bcp47 === code)?.id ?? "hi";
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Could not read transliteration request." },
      { status: 400 }
    );
  }

  const input = typeof body.input === "string" ? body.input.trim() : "";
  const sourceLanguageCode =
    typeof body.source_language_code === "string"
      ? body.source_language_code.trim()
      : "";
  const targetLanguageCode = "en-IN";

  if (!input) {
    return NextResponse.json(
      { error: "Nothing to transliterate." },
      { status: 400 }
    );
  }

  if (input.length > 1000) {
    return NextResponse.json(
      { error: "Text is too long to transliterate (max 1000 chars)." },
      { status: 400 }
    );
  }

  if (!SUPPORTED_SOURCE_CODES.has(sourceLanguageCode)) {
    return NextResponse.json(
      { error: "Please choose a supported Indian script language." },
      { status: 400 }
    );
  }

  const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";
  if (mockMode) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    return NextResponse.json(
      {
        transliterated_text: buildMockTransliteration(
          input,
          bcp47ToLanguage(sourceLanguageCode)
        ),
        source_language_code: sourceLanguageCode,
      },
      { status: 200 }
    );
  }

  try {
    getSarvamApiKey();
  } catch (err) {
    console.error("[/api/transliterate]", {
      stage: "config",
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Transliteration is temporarily unavailable. Please try again shortly." },
      { status: 500 }
    );
  }

  const limit = checkLiveRateLimit(getClientIp(req.headers), Date.now(), {
    bucket: "transliterate",
    cooldownMs: 2_000,
    hourlyLimit: 40,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { error: limit.reason ?? "Please wait a moment before transliterating again." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  try {
    const response = await sarvamFetch(
      "/transliterate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input,
          source_language_code: sourceLanguageCode,
          target_language_code: targetLanguageCode,
        }),
      },
      { step: "Transliterate", timeoutMs: 15_000 }
    );

    const data = (await response.json()) as SarvamTransliterateResponse;
    const transliteratedText = data.transliterated_text?.trim() ?? "";

    if (!transliteratedText) {
      throw new SarvamApiError(
        "Transliterate",
        "Sarvam did not return transliterated text.",
        502
      );
    }

    return NextResponse.json(
      {
        transliterated_text: transliteratedText,
        source_language_code: data.source_language_code ?? sourceLanguageCode,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SarvamApiError) {
      console.error("[/api/transliterate]", {
        stage: err.step,
        status: err.status,
        message: err.userMessage,
      });
    } else {
      console.error("[/api/transliterate]", {
        stage: "Transliterate",
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const status = err instanceof SarvamApiError ? err.status : 502;
    const message =
      status === 429
        ? "Too many transliteration requests right now — please wait a few seconds."
        : status === 504
          ? "Transliteration timed out — please try again."
          : "Couldn't convert to English letters right now.";

    return NextResponse.json({ error: message }, { status });
  }
}
