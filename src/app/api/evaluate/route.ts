import { NextRequest, NextResponse } from "next/server";
import { buildMockEvaluation, SAMPLE_CARTS } from "@/lib/samples";
import { isLanguage, isPersona, Language, Persona } from "@/lib/types";

interface ParsedPayload {
  itemName: string;
  price: number;
  pitchText: string;
  hasScreenshot: boolean;
  hasAudio: boolean;
  isSample: boolean;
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
      hasScreenshot: screenshot instanceof File && screenshot.size > 0,
      hasAudio: audio instanceof File && audio.size > 0,
      isSample: formData.get("isSample") === "true",
      language: isLanguage(rawLang) ? rawLang : "en",
      persona: isPersona(rawPersona) ? rawPersona : "parent",
    };
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return {
    itemName: typeof body.itemName === "string" ? body.itemName.trim() : "",
    price: parsePrice(body.price),
    pitchText: typeof body.pitchText === "string" ? body.pitchText.trim() : "",
    hasScreenshot: Boolean(body.hasScreenshot),
    hasAudio: Boolean(body.hasAudio),
    isSample: Boolean(body.isSample),
    language: isLanguage(body.language) ? body.language : "en",
    persona: isPersona(body.persona) ? body.persona : "parent",
  };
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

  if (!payload.hasScreenshot && !hasValidManual) {
    return NextResponse.json(
      {
        error:
          "Upload a cart screenshot or enter both an item name and a price greater than ₹0.",
      },
      { status: 400 }
    );
  }

  const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";

  if (!mockMode) {
    return NextResponse.json(
      {
        error:
          "Live Sarvam pipeline is not wired yet (Phase 2). Set MOCK_MODE=true in .env.local to test with mock verdicts.",
      },
      { status: 501 }
    );
  }

  // Brief simulated latency so the loading state & pipeline steps read clearly.
  await new Promise((resolve) => setTimeout(resolve, 650));

  const fallbackSample = SAMPLE_CARTS[0];
  const itemName = hasValidManual ? payload.itemName : fallbackSample.itemName;
  const price = hasValidManual ? payload.price : fallbackSample.price;
  const pitchText =
    payload.pitchText ||
    (payload.hasAudio
      ? "Voice pitch recorded (mock mode skips Saaras STT transcription)."
      : fallbackSample.pitchText);

  const source = payload.isSample
    ? "sample"
    : payload.hasScreenshot && !hasValidManual
      ? "screenshot"
      : "manual";

  const result = buildMockEvaluation({
    itemName,
    price,
    pitchText,
    source,
    language: payload.language,
    persona: payload.persona,
  });

  return NextResponse.json(result, { status: 200 });
}
