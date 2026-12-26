import { NextRequest, NextResponse } from "next/server";
import { checkLiveRateLimit, getClientIp } from "@/lib/rateLimit";
import { getSarvamApiKey, SarvamApiError } from "@/lib/sarvam/client";
import { dictateCartItem } from "@/lib/sarvam/dictate";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  let audioFile: File | null = null;
  try {
    const formData = await req.formData();
    const audio = formData.get("audio");
    if (audio instanceof File && audio.size > 0) {
      audioFile = audio;
    }
  } catch {
    return NextResponse.json(
      { error: "Couldn't read the voice clip. Please try again." },
      { status: 400 }
    );
  }

  if (!audioFile) {
    return NextResponse.json(
      { error: "No voice clip received. Please tap Speak Item & Price again." },
      { status: 400 }
    );
  }

  const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";
  if (mockMode) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    return NextResponse.json(
      {
        item: "Swiggy Cheese Burst Pizza",
        price: 649,
        text: "Swiggy Cheese Burst Pizza for ₹649",
        detectedLanguage: "hi-IN",
        corrections: [],
      },
      { status: 200 }
    );
  }

  try {
    getSarvamApiKey();
  } catch (err) {
    console.error("[/api/dictate]", {
      stage: "config",
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Voice entry is temporarily unavailable. Please type it instead." },
      { status: 500 }
    );
  }

  const limit = checkLiveRateLimit(getClientIp(req.headers), Date.now(), {
    bucket: "dictate",
    cooldownMs: 3_000,
    hourlyLimit: 30,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { error: limit.reason ?? "Please wait a moment before dictating again." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  try {
    const result = await dictateCartItem(audioFile);
    return NextResponse.json(
      {
        item: result.item,
        price: result.price,
        text: result.text,
        detectedLanguage: result.detectedLanguage,
        corrections: result.corrections,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SarvamApiError) {
      console.error("[/api/dictate]", {
        stage: err.step,
        status: err.status,
        message: err.userMessage,
      });
    } else {
      console.error("[/api/dictate]", {
        stage: "Sarvam Dictate",
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const status = err instanceof SarvamApiError ? err.status : 502;
    const message =
      status === 422
        ? "Couldn't catch the item and price clearly — try speaking a bit closer or type it in."
        : status === 429
          ? "Too many voice requests right now — please wait a few seconds."
          : status === 504
            ? "Voice entry timed out — please try again."
            : "Couldn't process the voice clip right now. Please type the item and price.";

    return NextResponse.json({ error: message }, { status });
  }
}
