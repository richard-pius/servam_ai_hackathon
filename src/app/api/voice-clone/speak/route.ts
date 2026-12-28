import { NextRequest, NextResponse } from "next/server";
import { checkLiveRateLimit, getClientIp } from "@/lib/rateLimit";
import { getSarvamApiKey, SarvamApiError } from "@/lib/sarvam/client";
import { speakWithClonedVoice } from "@/lib/sarvam/voiceClone";
import { getSarvamTtsLang, isLanguage } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Could not read voice playback request." },
      { status: 400 }
    );
  }

  const voiceId = typeof body.voice_id === "string" ? body.voice_id.trim() : "";
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const rawLang = typeof body.language_code === "string" ? body.language_code.trim() : "";
  const languageCode = rawLang
    ? isLanguage(rawLang)
      ? getSarvamTtsLang(rawLang)
      : rawLang
    : undefined;

  if (!voiceId) {
    return NextResponse.json(
      { error: "Missing voice_id for cloned voice playback." },
      { status: 400 }
    );
  }

  if (!text) {
    return NextResponse.json(
      { error: "Nothing to speak." },
      { status: 400 }
    );
  }

  if (text.length > 500) {
    return NextResponse.json(
      { error: "Text is too long to synthesize." },
      { status: 400 }
    );
  }

  const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";
  if (mockMode || voiceId.startsWith("mock-")) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    return NextResponse.json(
      {
        audioBase64: null,
        audioMimeType: null,
        mode: "mock",
      },
      { status: 200 }
    );
  }

  try {
    getSarvamApiKey();
  } catch (err) {
    console.error("[/api/voice-clone/speak]", {
      stage: "config",
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Cloned voice playback is temporarily unavailable." },
      { status: 500 }
    );
  }

  const limit = checkLiveRateLimit(getClientIp(req.headers), Date.now(), {
    bucket: "voice-clone-speak",
    cooldownMs: 3_000,
    hourlyLimit: 30,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { error: limit.reason ?? "Please wait a moment before trying again." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  try {
    const result = await speakWithClonedVoice({ voiceId, text, languageCode });
    return NextResponse.json(
      {
        audioBase64: result.audioBase64,
        audioMimeType: result.mimeType,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SarvamApiError) {
      console.error("[/api/voice-clone/speak]", {
        stage: err.step,
        status: err.status,
        message: err.userMessage,
      });
    } else {
      console.error("[/api/voice-clone/speak]", {
        stage: "Voice Clone Speak",
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const status = err instanceof SarvamApiError ? err.status : 502;
    const message =
      status === 429
        ? "Too many cloned voice requests right now — falling back to default voice."
        : status === 504
          ? "Cloned voice timed out — falling back to default voice."
          : "Couldn't synthesize with your cloned voice right now.";

    return NextResponse.json({ error: message }, { status });
  }
}
