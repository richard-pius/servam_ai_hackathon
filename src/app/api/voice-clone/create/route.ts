import { NextRequest, NextResponse } from "next/server";
import { checkLiveRateLimit, getClientIp } from "@/lib/rateLimit";
import { getSarvamApiKey, SarvamApiError } from "@/lib/sarvam/client";
import { createClonedVoice } from "@/lib/sarvam/voiceClone";
import { getSarvamTtsLang, isLanguage } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

export async function POST(req: NextRequest) {
  let file: File | null = null;
  let name = "My Bouncer Voice";
  let language = "en-IN";

  try {
    const formData = await req.formData();
    const rawFile = formData.get("file");
    if (rawFile instanceof File && rawFile.size > 0) {
      file = rawFile;
    }

    const rawName = formData.get("name");
    if (typeof rawName === "string" && rawName.trim()) {
      name = rawName.trim().slice(0, 60);
    }

    const rawLang = formData.get("language");
    if (typeof rawLang === "string" && rawLang.trim()) {
      const trimmed = rawLang.trim();
      language = isLanguage(trimmed) ? getSarvamTtsLang(trimmed) : trimmed;
    }
  } catch {
    return NextResponse.json(
      { error: "Couldn't read the voice upload. Please try recording again." },
      { status: 400 }
    );
  }

  if (!file) {
    return NextResponse.json(
      { error: "Please record a 10–15s voice clip before creating your voice." },
      { status: 400 }
    );
  }

  if (file.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Audio clip is too large (max 15 MB). Keep it to 10–15 seconds." },
      { status: 400 }
    );
  }

  const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";
  if (mockMode) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return NextResponse.json(
      {
        voice_id: `mock-svc-${Date.now().toString(36)}`,
        reference_text:
          "Mock mode: sample voice saved locally. Switch off MOCK_MODE for live Sarvam cloning.",
      },
      { status: 200 }
    );
  }

  try {
    getSarvamApiKey();
  } catch (err) {
    console.error("[/api/voice-clone/create]", {
      stage: "config",
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Voice cloning is temporarily unavailable. Please try again shortly." },
      { status: 500 }
    );
  }

  const limit = checkLiveRateLimit(getClientIp(req.headers), Date.now(), {
    bucket: "voice-clone-create",
    cooldownMs: 10_000,
    hourlyLimit: 10,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { error: limit.reason ?? "Please wait a moment before cloning another voice." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  try {
    const result = await createClonedVoice({ file, name, language });
    return NextResponse.json(
      {
        voice_id: result.voiceId,
        reference_text: result.referenceText,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SarvamApiError) {
      console.error("[/api/voice-clone/create]", {
        stage: err.step,
        status: err.status,
        message: err.userMessage,
      });
    } else {
      console.error("[/api/voice-clone/create]", {
        stage: "Voice Clone Create",
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const status = err instanceof SarvamApiError ? err.status : 502;
    const message =
      status === 429
        ? "Too many voice clone requests right now — please wait a few seconds."
        : status === 504
          ? "Voice cloning timed out — try a shorter, clearer 10–15s clip."
          : err instanceof SarvamApiError && status >= 400 && status < 500
            ? err.userMessage
            : "Couldn't create your cloned voice right now. Please try again.";

    return NextResponse.json({ error: message }, { status });
  }
}
