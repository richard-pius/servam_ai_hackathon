import { NextRequest, NextResponse } from "next/server";
import { checkLiveRateLimit, getClientIp } from "@/lib/rateLimit";
import { buildMockEvaluation, SAMPLE_CARTS } from "@/lib/samples";
import { synthesizeSpeech } from "@/lib/sarvam/bulbul";
import { getSarvamApiKey, SarvamApiError } from "@/lib/sarvam/client";
import {
  extractCartDetails,
  parseCartScreenshot,
} from "@/lib/sarvam/documentAi";
import { hasNonAsciiScript, translateText } from "@/lib/sarvam/mayura";
import { scoreWithPrism } from "@/lib/sarvam/prism";
import { translatePitchAudio } from "@/lib/sarvam/saaras";
import { generateVerdict } from "@/lib/sarvam/verdict";
import {
  EvaluateResponse,
  formatINR,
  getLanguageBcp47,
  isLanguage,
  isPersona,
  Language,
  Persona,
} from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface ParsedPayload {
  itemName: string;
  price: number;
  pitchText: string;
  screenshotFile: File | null;
  audioFile: File | null;
  language: Language;
  persona: Persona;
}

function parsePrice(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (typeof value === "string") {
    const cleaned = value.replace(/[₹,\s]/g, "");
    if (!cleaned) return NaN;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}

async function parseRequest(req: NextRequest): Promise<ParsedPayload> {
  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const screenshot = formData.get("screenshot");
    const audio = formData.get("audio");
    const rawLang = formData.get("language");
    const rawPersona = formData.get("persona");

    return {
      itemName: String(formData.get("itemName") ?? "").trim(),
      price: parsePrice(formData.get("price")),
      pitchText: String(formData.get("pitchText") ?? "").trim(),
      screenshotFile: screenshot instanceof File && screenshot.size > 0 ? screenshot : null,
      audioFile: audio instanceof File && audio.size > 0 ? audio : null,
      language: isLanguage(rawLang) ? rawLang : "en",
      persona: isPersona(rawPersona) ? rawPersona : "parent",
    };
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return {
    itemName: typeof body.itemName === "string" ? body.itemName.trim() : "",
    price: parsePrice(body.price),
    pitchText: typeof body.pitchText === "string" ? body.pitchText.trim() : "",
    screenshotFile: null,
    audioFile: null,
    language: isLanguage(body.language) ? body.language : "en",
    persona: isPersona(body.persona) ? body.persona : "parent",
  };
}

function logSarvamFailure(stage: string, err: unknown): void {
  if (err instanceof SarvamApiError) {
    console.error("[/api/evaluate]", {
      stage: err.step || stage,
      status: err.status,
      message: err.userMessage,
    });
    return;
  }
  console.error("[/api/evaluate]", {
    stage,
    status: 502,
    message: err instanceof Error ? err.message : String(err),
  });
}

export async function POST(req: NextRequest) {
  let payload: ParsedPayload;
  try {
    payload = await parseRequest(req);
  } catch {
    return NextResponse.json(
      { error: "Could not parse request payload. Please try again." },
      { status: 400 }
    );
  }

  const hasValidManual =
    payload.itemName.length > 0 && Number.isFinite(payload.price) && payload.price > 0;

  if (!payload.screenshotFile && !hasValidManual) {
    return NextResponse.json(
      {
        error:
          "Upload a cart screenshot or enter both an item name and a price greater than ₹0.",
      },
      { status: 400 }
    );
  }

  const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";

  // Only MOCK_MODE=true returns cached mock responses (0 API credits).
  if (mockMode) {
    await new Promise((resolve) => setTimeout(resolve, 650));

    const fallbackSample = SAMPLE_CARTS[0];
    const itemName = hasValidManual ? payload.itemName : fallbackSample.itemName;
    const price = hasValidManual ? payload.price : fallbackSample.price;
    const pitchText =
      payload.pitchText ||
      (payload.audioFile ? "Voice pitch recorded." : fallbackSample.pitchText);

    const source =
      payload.screenshotFile && !hasValidManual ? "screenshot" : "manual";

    const mockResult = buildMockEvaluation({
      itemName,
      price,
      pitchText,
      source,
      language: payload.language,
      persona: payload.persona,
    });

    return NextResponse.json(mockResult, { status: 200 });
  }

  // Fail fast if SARVAM_API_KEY is missing in live mode.
  try {
    getSarvamApiKey();
  } catch (err) {
    logSarvamFailure("config", err);
    return NextResponse.json(
      { error: "The service is temporarily unavailable. Please try again shortly." },
      { status: 500 }
    );
  }

  // Per-IP cooldown (10s) & hourly soft cap (15/hr) apply only to live Sarvam calls.
  const limit = checkLiveRateLimit(getClientIp(req.headers));
  if (!limit.allowed) {
    return NextResponse.json(
      { error: limit.reason ?? "Please wait a moment before checking another cart." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  const warnings: string[] = [];

  // Steps 1 & 2 (concurrent): Document AI Parse (optional) + Saaras STT or Mayura Translate (optional).
  let parsedCartText = "";
  let screenshotFailed = false;
  let transcriptEn = payload.pitchText;
  let detectedLanguage: string | null = null;

  const docTask = payload.screenshotFile
    ? parseCartScreenshot(payload.screenshotFile, getLanguageBcp47(payload.language))
        .then((text) => {
          parsedCartText = text;
        })
        .catch((err) => {
          screenshotFailed = true;
          logSarvamFailure("Document AI", err);
          if (hasValidManual) {
            warnings.push(
              "Couldn't read the screenshot automatically — using your entered item and price instead."
            );
          } else {
            throw err;
          }
        })
    : Promise.resolve();

  const shouldMayuraTranslate =
    !payload.audioFile &&
    payload.pitchText.length > 0 &&
    (hasNonAsciiScript(payload.pitchText) || payload.language !== "en");

  const sttTask = payload.audioFile
    ? translatePitchAudio(payload.audioFile)
        .then((stt) => {
          transcriptEn = stt.transcriptEn;
          detectedLanguage = stt.detectedLanguage;
        })
        .catch((err) => {
          logSarvamFailure("Saaras STT", err);
          if (payload.pitchText) {
            warnings.push(
              "Couldn't transcribe your voice note — using your typed excuse instead."
            );
          } else {
            transcriptEn =
              "No voice note captured; evaluated from cart details.";
            warnings.push(
              "Couldn't hear the voice note clearly — evaluated using your cart details."
            );
          }
        })
    : shouldMayuraTranslate
      ? translateText({
          input: payload.pitchText,
          sourceLanguageCode: "auto",
          targetLanguageCode: "en-IN",
          mode: "modern-colloquial",
        })
          .then((tr) => {
            transcriptEn = tr.translatedText;
            detectedLanguage = tr.sourceLanguageCode;
          })
          .catch((err) => {
            // Non-fatal fallback: keep original typed pitch if Mayura fails.
            logSarvamFailure("Mayura Translate", err);
            transcriptEn = payload.pitchText;
          })
      : Promise.resolve();

  try {
    await Promise.all([docTask, sttTask]);
  } catch (err) {
    const status = err instanceof SarvamApiError ? err.status : 502;
    return NextResponse.json(
      {
        error:
          "Couldn't read the screenshot automatically — please enter the item and price.",
      },
      { status }
    );
  }

  const extracted = parsedCartText
    ? extractCartDetails(parsedCartText, payload.itemName, payload.price)
    : {
        item: payload.itemName || "Cart Item",
        price: Number.isFinite(payload.price) && payload.price > 0 ? Math.round(payload.price) : 0,
      };

  if (parsedCartText && extracted.price <= 0) {
    warnings.push(
      "Couldn't detect the total price from the screenshot — enter it manually to track savings in your Vault."
    );
  }

  const finalPitch =
    transcriptEn.trim() ||
    "Added this to my cart because it looks tempting right now.";

  const cartSummary = parsedCartText
    ? `Extracted item: ${extracted.item}\nEstimated price: ${formatINR(extracted.price)}\n\nParsed cart text:\n${parsedCartText.slice(0, 1600)}`
    : `Item: ${extracted.item}\nPrice: ${formatINR(extracted.price)}`;

  let currentStage = "Sarvam Prism";
  try {
    // Step 3: Sarvam Prism (choice + 1-5 score in one synchronous request).
    const prism = await scoreWithPrism({
      cartSummary,
      pitchEn: finalPitch,
    });

    // Step 4: Sarvam 105B (2-sentence verdict, reasoning_effort: "none", max_tokens: 300).
    currentStage = "Sarvam 105B";
    const verdict = await generateVerdict({
      item: extracted.item,
      price: extracted.price,
      pitchEn: finalPitch,
      topCategory: prism.topCategory,
      impulseScore: prism.impulseScore,
      language: payload.language,
      persona: payload.persona,
    });

    // Step 5: Bulbul v4 Flash TTS (non-fatal fallback to browser speech if it fails).
    currentStage = "Bulbul TTS";
    let audioBase64: string | null = null;
    let audioMimeType: string | null = null;
    try {
      const tts = await synthesizeSpeech(verdict, payload.language);
      audioBase64 = tts.audioBase64;
      audioMimeType = tts.mimeType;
    } catch (err) {
      logSarvamFailure("Bulbul TTS", err);
      warnings.push("Using device voice for playback.");
    }

    const result: EvaluateResponse = {
      mode: "live",
      extractedItem: extracted.item,
      extractedPrice: extracted.price,
      source: payload.screenshotFile && !screenshotFailed ? "screenshot" : "manual",
      transcriptEn: finalPitch,
      detectedLanguage,
      probabilities: prism.probabilities,
      topCategory: prism.topCategory,
      impulseScore: prism.impulseScore,
      verdict,
      language: payload.language,
      persona: payload.persona,
      audioBase64,
      audioMimeType,
      warnings: warnings.length > 0 ? warnings : undefined,
    };

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    logSarvamFailure(currentStage, err);
    const status = err instanceof SarvamApiError ? err.status : 502;
    const message =
      status === 400 || status === 422
        ? "Couldn't evaluate that cart. Please double-check your item details and try again."
        : status === 429
          ? "We're getting a lot of requests right now — please wait a few seconds and try again."
          : status === 504
            ? "That took a little too long. Please try again in a moment."
            : "Couldn't complete the check right now. Please try again in a moment.";
    return NextResponse.json({ error: message }, { status });
  }
}
