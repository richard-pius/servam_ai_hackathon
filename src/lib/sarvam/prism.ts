import { PRISM_CATEGORIES, PrismCategory } from "@/lib/types";
import { SarvamApiError, sarvamFetch } from "./client";

interface PrismScoreAnswer {
  score?: number | string;
  value?: number | string;
  expected_score?: number | string;
  raw_score?: number | string;
  legend?: Record<string, string>;
  probabilities?: Record<string, number>;
}

interface PrismResponse {
  answers?: {
    category?: {
      choice?: string;
      probabilities?: Record<string, number>;
    };
    impulse_score?: PrismScoreAnswer;
  };
}

export interface PrismResult {
  probabilities: Record<PrismCategory, number>;
  topCategory: PrismCategory;
  impulseScore: 1 | 2 | 3 | 4 | 5;
}

const SCORE_LEVELS = [
  "1 - Essential Need",
  "2 - Planned & Sensible",
  "3 - Borderline Want",
  "4 - Likely Impulse",
  "5 - Pure Impulse",
] as const;

function normalizeToHundred(
  raw: Record<PrismCategory, number>
): Record<PrismCategory, number> {
  const total = PRISM_CATEGORIES.reduce((sum, key) => sum + Math.max(0, raw[key]), 0);
  if (total <= 0) {
    return {
      "Genuine Need": 25,
      "Late-Night Craving": 25,
      "Pure FOMO": 25,
      "Budget Safe": 25,
    };
  }

  const scaled = PRISM_CATEGORIES.map((key) => {
    const exact = (Math.max(0, raw[key]) / total) * 100;
    return { key, exact, rounded: Math.floor(exact) };
  });

  let remainder = 100 - scaled.reduce((sum, item) => sum + item.rounded, 0);
  scaled
    .slice()
    .sort((a, b) => (b.exact - b.rounded) - (a.exact - a.rounded))
    .forEach((item) => {
      if (remainder > 0) {
        item.rounded += 1;
        remainder -= 1;
      }
    });

  return scaled.reduce(
    (acc, item) => {
      acc[item.key] = item.rounded;
      return acc;
    },
    {} as Record<PrismCategory, number>
  );
}

function parseImpulseScore(
  answer: PrismScoreAnswer | undefined
): 1 | 2 | 3 | 4 | 5 {
  // Check primary and alternate numeric score keys (live Prism uses 0..4 index scale).
  const candidateValues: unknown[] = [
    answer?.score,
    answer?.expected_score,
    answer?.raw_score,
    answer?.value,
  ];

  for (const raw of candidateValues) {
    if (typeof raw === "number" && Number.isFinite(raw)) {
      const mapped = Math.round(raw + 1);
      return Math.min(5, Math.max(1, mapped)) as 1 | 2 | 3 | 4 | 5;
    }

    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (!trimmed) continue;

      // Exact label match first (e.g., "4 - Likely Impulse").
      const labelIdx = SCORE_LEVELS.findIndex((label) => label === trimmed);
      if (labelIdx >= 0) return (labelIdx + 1) as 1 | 2 | 3 | 4 | 5;

      // Pure numeric string (int or float, e.g., "2.5" or "0.5") — parse BEFORE regex
      // so decimal digits like ".5" are never mistaken for score 5.
      if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
        const numeric = Number(trimmed);
        if (Number.isFinite(numeric)) {
          const mapped = Math.round(numeric + 1);
          return Math.min(5, Math.max(1, mapped)) as 1 | 2 | 3 | 4 | 5;
        }
      }

      // Leading level label like "4 - Likely Impulse" or "Score: 2".
      const leadingMatch = trimmed.match(/^(?:score\s*[:=-]?\s*)?([1-5])(?:\s*[-:\/]|\b)/i);
      if (leadingMatch) {
        return Number(leadingMatch[1]) as 1 | 2 | 3 | 4 | 5;
      }
    }
  }

  if (answer?.probabilities) {
    let weighted = 0;
    let weightSum = 0;
    for (const [key, rawProb] of Object.entries(answer.probabilities)) {
      const p = Number(rawProb);
      if (!Number.isFinite(p) || p <= 0) continue;
      const numericIndex = Number(key);
      if (Number.isInteger(numericIndex) && numericIndex >= 0 && numericIndex <= 4) {
        weighted += (numericIndex + 1) * p;
        weightSum += p;
        continue;
      }
      const labelIdx = SCORE_LEVELS.findIndex((label) => label === key);
      if (labelIdx >= 0) {
        weighted += (labelIdx + 1) * p;
        weightSum += p;
      }
    }
    if (weightSum > 0) {
      const rounded = Math.round(weighted / weightSum);
      return Math.min(5, Math.max(1, rounded)) as 1 | 2 | 3 | 4 | 5;
    }
  }

  console.warn(
    "[Sarvam Prism] Could not parse impulse_score from response; falling back to 3.",
    { received: answer }
  );
  return 3;
}

export async function scoreWithPrism(params: {
  cartSummary: string;
  pitchEn: string;
}): Promise<PrismResult> {
  // Strictly text-only payload: no temperature, max_tokens, stream, or images.
  const payload = {
    model: "sarvam-prism",
    state: `Cart details:\n${params.cartSummary.slice(0, 2000)}\n\nUser justification (English):\n${params.pitchEn.slice(0, 800)}`,
    questions: {
      category: {
        type: "choice",
        instructions:
          "Classify this purchase attempt into the single best category.",
        criteria: {
          "Genuine Need":
            "Essential, practical, replacement, medicine, grocery, book, or work/study necessity.",
          "Late-Night Craving":
            "Impulse food, dessert, delivery app order, or tiredness/comfort reward.",
          "Pure FOMO":
            "Trend-driven, social media hype, scarcity/sale pressure, aesthetic upgrade, or non-essential want.",
          "Budget Safe":
            "Reasonable planned small treat or low-risk value purchase with clear utility.",
        },
      },
      impulse_score: {
        type: "score",
        instructions:
          "Rate how impulsive this purchase is from 1 (very rational need) to 5 (extreme impulse).",
        criteria: [...SCORE_LEVELS],
      },
    },
  };

  const response = await sarvamFetch(
    "/v2/systemone",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    { step: "Sarvam Prism", timeoutMs: 15_000 }
  );

  const data = (await response.json()) as PrismResponse;
  const rawProbs = data.answers?.category?.probabilities;

  if (!rawProbs || typeof rawProbs !== "object") {
    throw new SarvamApiError(
      "Sarvam Prism",
      "Sarvam Prism returned an unexpected response without category probabilities.",
      502
    );
  }

  const extractedRaw = PRISM_CATEGORIES.reduce(
    (acc, category) => {
      const value = Number(rawProbs[category] ?? 0);
      acc[category] = Number.isFinite(value) ? value : 0;
      return acc;
    },
    {} as Record<PrismCategory, number>
  );

  const probabilities = normalizeToHundred(extractedRaw);
  const topChoice = data.answers?.category?.choice;
  const topCategory = PRISM_CATEGORIES.includes(topChoice as PrismCategory)
    ? (topChoice as PrismCategory)
    : PRISM_CATEGORIES.reduce((best, key) =>
        probabilities[key] > probabilities[best] ? key : best
      );

  const impulseScore = parseImpulseScore(data.answers?.impulse_score);

  return {
    probabilities,
    topCategory,
    impulseScore,
  };
}
