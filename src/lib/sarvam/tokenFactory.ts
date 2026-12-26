import {
  AlternativeCategory,
  AlternativeLink,
  buildShoppingLinks,
  sanitizeSearchQuery,
} from "@/lib/samples";
import { formatINR, PrismCategory } from "@/lib/types";
import { SarvamApiError, sarvamFetch } from "./client";

export interface CheaperAlternative {
  title: string;
  reason: string;
  savingsInr: number;
  category: AlternativeCategory;
  searchQuery: string;
  links: AlternativeLink[];
}

export interface AlternativesResult {
  alternatives: CheaperAlternative[];
  modelUsed: string;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) return fenceMatch[1].trim();
  return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
}

function parseAlternativesJson(
  rawContent: string,
  maxPrice: number
): CheaperAlternative[] {
  const stripped = stripMarkdownFences(rawContent);
  let parsed: unknown;

  try {
    parsed = JSON.parse(stripped);
  } catch {
    const arrayMatch = stripped.match(/\[[\s\S]*\]/);
    if (!arrayMatch) {
      throw new Error("Response did not contain a JSON array.");
    }
    parsed = JSON.parse(arrayMatch[0]);
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && "alternatives" in parsed
      ? (parsed as { alternatives?: unknown }).alternatives
      : null;

  if (!Array.isArray(list) || list.length === 0) {
    throw new Error("No alternatives array found in response.");
  }

  const normalized: CheaperAlternative[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const title = typeof obj.title === "string" ? obj.title.trim() : "";
    const reason = typeof obj.reason === "string" ? obj.reason.trim() : "";
    const rawSavings =
      typeof obj.savingsInr === "number"
        ? obj.savingsInr
        : typeof obj.savings === "number"
          ? obj.savings
          : Number(String(obj.savingsInr ?? obj.savings ?? "").replace(/[₹,\s]/g, ""));

    if (!title || !reason) continue;
    const boundedSavings =
      Number.isFinite(rawSavings) && rawSavings > 0
        ? Math.round(maxPrice > 0 ? Math.min(rawSavings, maxPrice) : rawSavings)
        : maxPrice > 0
          ? Math.round(maxPrice * 0.4)
          : 200;

    const rawCategory =
      typeof obj.category === "string" ? obj.category.trim().toLowerCase() : "";
    const category: AlternativeCategory =
      rawCategory === "food" || rawCategory === "shopping" || rawCategory === "habit"
        ? rawCategory
        : "habit";
    const searchQuery =
      category === "habit" ? "" : sanitizeSearchQuery(obj.searchQuery);
    const links = buildShoppingLinks(category, searchQuery);

    normalized.push({
      title: title.slice(0, 72),
      reason: reason.slice(0, 150),
      savingsInr: boundedSavings,
      category,
      searchQuery,
      links,
    });
    if (normalized.length === 3) break;
  }

  if (normalized.length === 0) {
    throw new Error("Parsed alternatives were empty.");
  }

  return normalized;
}

async function callTokenFactoryModel(
  model: "glm5.3-flash" | "gemma4",
  systemPrompt: string,
  userPrompt: string,
  price: number
): Promise<AlternativesResult> {
  const payload: Record<string, unknown> = {
    model,
    max_tokens: 900,
    temperature: 0.6,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };

  // Verified from docs.sarvam.ai: glm5.3-flash accepts low | high | max (not "none");
  // gemma4 skips reasoning by default, so omit reasoning_effort for gemma4.
  if (model === "glm5.3-flash") {
    payload.reasoning_effort = "low";
  }

  const response = await sarvamFetch(
    "/v2/chat/completions",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    { step: `Token Factory (${model})`, timeoutMs: 25_000 }
  );

  const data = (await response.json()) as ChatCompletionResponse;
  const content = data.choices?.[0]?.message?.content ?? "";

  if (!content.trim()) {
    throw new SarvamApiError(
      `Token Factory (${model})`,
      `${model} returned empty content.`,
      502
    );
  }

  const alternatives = parseAlternativesJson(content, price);
  return {
    alternatives,
    modelUsed: data.model ?? model,
  };
}

export async function generateCheaperAlternatives(params: {
  item: string;
  price: number;
  category?: PrismCategory;
}): Promise<AlternativesResult> {
  const priceDisplay = params.price > 0 ? formatINR(params.price) : "unknown price";

  const systemPrompt = [
    "You help Indian shoppers avoid impulse purchases by suggesting 3 practical, India-grounded cheaper alternatives or cooling-off swaps.",
    "Include a mix of: (1) a cheaper buyable swap or local/budget option, (2) a value/smaller/refurbished swap, and (3) a smart wait-for-sale or cooling-off habit.",
    "Do NOT output any URLs. Instead, set category to \"food\", \"shopping\", or \"habit\", and set searchQuery to a short 2–5 word search phrase (or empty string \"\" when category is \"habit\").",
    "Return ONLY a valid JSON array of exactly 3 objects with no extra text or markdown:",
    '[{"title":"short title (max 7 words)","reason":"1 concise India-specific sentence (max 22 words)","savingsInr":integer,"category":"food"|"shopping"|"habit","searchQuery":"2-5 word search phrase or empty string"}]',
    "savingsInr must be a realistic positive integer <= the item price when price is known.",
  ].join("\n");

  const userPrompt = [
    `Item: ${params.item}`,
    `Price: ${priceDisplay}`,
    params.category ? `Impulse category: ${params.category}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    return await callTokenFactoryModel(
      "glm5.3-flash",
      systemPrompt,
      userPrompt,
      params.price
    );
  } catch (primaryErr) {
    console.error("[Token Factory]", {
      stage: "glm5.3-flash fallback",
      message: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
    });

    try {
      return await callTokenFactoryModel(
        "gemma4",
        systemPrompt,
        userPrompt,
        params.price
      );
    } catch (fallbackErr) {
      if (fallbackErr instanceof SarvamApiError) throw fallbackErr;
      throw new SarvamApiError(
        "Token Factory",
        fallbackErr instanceof Error
          ? fallbackErr.message
          : "Could not parse alternatives from Token Factory.",
        502
      );
    }
  }
}
