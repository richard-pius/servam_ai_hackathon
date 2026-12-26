import { SarvamApiError, sarvamFetch } from "./client";

interface DictateCorrection {
  heard?: string;
  source?: string;
  wrote?: string;
}

interface DictateResponse {
  transcript?: string;
  text?: string;
  output?: string;
  corrections?: DictateCorrection[];
  language_code?: string | null;
  model?: string;
}

export interface DictateCartResult {
  item: string;
  price: number;
  text: string;
  transcript: string;
  detectedLanguage: string | null;
  corrections: DictateCorrection[];
}

const ECOMMERCE_VOCABULARY = [
  "Swiggy",
  "Zomato",
  "Blinkit",
  "Zepto",
  "Amazon",
  "Flipkart",
  "Myntra",
  "Nykaa",
  "Ajio",
  "Instamart",
];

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

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (match?.[1]) return match[1].trim();
  return trimmed;
}

function parseDictateOutput(
  outputRaw: string | undefined,
  polishedText: string,
  transcript: string
): { item: string; price: number } {
  if (outputRaw && outputRaw.trim()) {
    try {
      const cleaned = stripCodeFences(outputRaw);
      const parsed = JSON.parse(cleaned) as {
        item?: unknown;
        price?: unknown;
      };
      const item = typeof parsed.item === "string" ? parsed.item.trim() : "";
      const rawPrice = Number(
        String(parsed.price ?? "").replace(/[₹,\s]/g, "")
      );
      const price =
        Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice) : 0;
      if (item || price > 0) {
        return { item: item.slice(0, 80), price };
      }
    } catch {
      // Fall back to regex extraction from polished text / raw transcript below.
    }
  }

  const source = polishedText || transcript;
  const priceMatch =
    source.match(/(?:₹|rs\.?|inr|rupees?|rupaye?)\s*([\d,]+(?:\.\d{1,2})?)/i) ??
    source.match(/([\d,]{2,7})\s*(?:rs\.?|inr|rupees?|rupaye?|₹)/i) ??
    source.match(/\b(\d{2,6})\b/);

  const extractedPrice = priceMatch?.[1]
    ? Math.round(Number(priceMatch[1].replace(/,/g, "")))
    : 0;

  let cleanedItem = source
    .replace(/(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d{1,2})?/gi, " ")
    .replace(/\b[\d,]{2,7}\s*(?:rupees?|rupaye?|rs\.?|inr)\b/gi, " ")
    .replace(/\b(?:from|on|via|se|ka|ki|ke|for|cost|costs|price|is)\b/gi, " ")
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleanedItem.length > 80) cleanedItem = cleanedItem.slice(0, 80).trim();

  return {
    item: cleanedItem,
    price: Number.isFinite(extractedPrice) && extractedPrice > 0 ? extractedPrice : 0,
  };
}

export async function dictateCartItem(audio: File): Promise<DictateCartResult> {
  // Strip ";codecs=opus" etc. so /v2/dictate accepts the browser audio MIME type cleanly.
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
      "Sarvam Dictate",
      "Recorded audio clip was empty. Please try again.",
      400
    );
  }

  const cleanBlob = new Blob([bytes], { type: cleanMime });

  const formData = new FormData();
  formData.append("file", cleanBlob, `cart-item.${ext}`);
  formData.append("model", "dictate-v1");
  formData.append("language_code", "auto");
  formData.append("mode", "codemix");
  formData.append("vocabulary", JSON.stringify(ECOMMERCE_VOCABULARY));
  formData.append(
    "style",
    JSON.stringify({
      preset: "clean",
      rules:
        "Translate the text into English. Write money amounts as digits with the ₹ symbol, for example ₹649.",
    })
  );
  formData.append(
    "output_rules",
    'Extract the cart item name and price as strictly valid JSON with no markdown: {"item":"<clean English item name including platform if mentioned>","price":<integer INR amount or 0 if not mentioned>}.'
  );

  // No trailing slash on /v2/dictate (avoids 307 redirect stripping auth headers).
  const response = await sarvamFetch(
    "/v2/dictate",
    {
      method: "POST",
      body: formData,
    },
    { step: "Sarvam Dictate", timeoutMs: 25_000 }
  );

  const data = (await response.json()) as DictateResponse;
  const text = (data.text ?? data.transcript ?? "").trim();
  const transcript = (data.transcript ?? "").trim();

  if (!text && !data.output) {
    throw new SarvamApiError(
      "Sarvam Dictate",
      "Could not hear an item or price clearly. Please try again.",
      422
    );
  }

  const extracted = parseDictateOutput(data.output, text, transcript);

  return {
    item: extracted.item,
    price: extracted.price,
    text,
    transcript,
    detectedLanguage: data.language_code ?? null,
    corrections: Array.isArray(data.corrections) ? data.corrections : [],
  };
}
