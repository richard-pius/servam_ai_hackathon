import { capVerdict } from "@/lib/samples";
import { formatINR, Language, Persona, PrismCategory } from "@/lib/types";
import { SarvamApiError, sarvamFetch } from "./client";

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

const LANGUAGE_INSTRUCTIONS: Record<Language, string> = {
  en: "Reply in crisp Indian English.",
  hi: "Reply in natural spoken Hindi using Devanagari script (हिन्दी).",
  hinglish:
    "Reply in natural conversational Hinglish using Roman script only (English + Hindi mix).",
  ml: "Reply in natural spoken Malayalam using Malayalam script (മലയാളം).",
  ta: "Reply in natural spoken Tamil using Tamil script (தமிழ்).",
  te: "Reply in natural spoken Telugu using Telugu script (తెలుగు).",
  kn: "Reply in natural spoken Kannada using Kannada script (ಕನ್ನಡ).",
  bn: "Reply in natural spoken Bengali using Bengali script (বাংলা).",
  mr: "Reply in natural spoken Marathi using Devanagari script (मराठी).",
  gu: "Reply in natural spoken Gujarati using Gujarati script (ગુજરાતી).",
  pa: "Reply in natural spoken Punjabi using Gurmukhi script (ਪੰਜਾਬੀ).",
  od: "Reply in natural spoken Odia using Odia script (ଓଡ଼ିଆ).",
};

const PERSONA_INSTRUCTIONS: Record<Persona, string> = {
  parent:
    "Adopt the persona of a witty, loving but Strict Desi Parent. Use relatable guilt, ghar ka khana, SIPs, or filter coffee comparisons.",
  friend:
    "Adopt the persona of a sharp, Practical Friend. Give a friendly reality check with zero shaming, comparing the spend to filter coffees, chai, or waiting 24 hours.",
};

function cleanVerdictText(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .replace(/\*\*|\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return capVerdict(cleaned);
}

export async function generateVerdict(params: {
  item: string;
  price: number;
  pitchEn: string;
  topCategory: PrismCategory;
  impulseScore: 1 | 2 | 3 | 4 | 5;
  language: Language;
  persona: Persona;
}): Promise<string> {
  const priceDisplay = params.price > 0 ? formatINR(params.price) : "this amount";
  const coffees = params.price > 0 ? Math.max(2, Math.round(params.price / 35)) : 10;

  const systemPrompt = [
    "You are Impulse-Buy Bouncer, helping an Indian shopper decide before paying.",
    PERSONA_INSTRUCTIONS[params.persona],
    LANGUAGE_INSTRUCTIONS[params.language],
    "Strict rules:",
    "- Write EXACTLY 2 punchy sentences.",
    "- Keep total output strictly under 230 characters (hard TTS budget is 250 characters).",
    "- No markdown, no hashtags, no emojis, no wrapping quotes.",
    "- Compare the price to something relatable (SIPs, filter coffees, cutting chai, or groceries).",
    "- If top category is Genuine Need or Budget Safe, reluctantly approve with a witty reminder.",
  ].join("\n");

  const userPrompt = [
    `Item: ${params.item}`,
    `Price: ${priceDisplay} (~${coffees} filter coffees)`,
    `Top category: ${params.topCategory}`,
    `Impulse score: ${params.impulseScore}/5`,
    `User excuse (English): ${params.pitchEn}`,
  ].join("\n");

  const response = await sarvamFetch(
    "/v2/chat/completions",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "sarvam-105b",
        reasoning_effort: "none",
        max_tokens: 300,
        temperature: 0.7,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    },
    { step: "Sarvam 105B", timeoutMs: 20_000 }
  );

  const data = (await response.json()) as ChatCompletionResponse;
  const content = data.choices?.[0]?.message?.content ?? "";
  const verdict = cleanVerdictText(content);

  if (!verdict) {
    throw new SarvamApiError(
      "Sarvam 105B",
      "Sarvam 105B returned an empty verdict.",
      502
    );
  }

  return verdict;
}
