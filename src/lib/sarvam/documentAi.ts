import { SarvamApiError, sarvamFetch } from "./client";

interface DocAiSubmitResponse {
  job_id?: string;
  status?: string;
}

interface DocAiStatusResponse {
  job_id?: string;
  status?: string;
  error?: string;
}

interface DocAiBlock {
  text?: string;
  content?: string;
  markdown?: string;
  reading_order?: number;
}

interface DocAiPage {
  page_number?: number;
  markdown?: string;
  text?: string;
  blocks?: DocAiBlock[];
}

interface DocAiDocument {
  markdown?: string;
  text?: string;
  pages?: DocAiPage[];
}

interface DocAiResultsResponse {
  markdown?: string;
  text?: string;
  documents?: DocAiDocument[];
  pages?: DocAiPage[];
}

const MAX_POLL_WAIT_MS = 25_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerValue: string | null): number {
  if (!headerValue) return 1500;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(3000, Math.max(1000, Math.round(seconds * 1000)));
  }
  return 1500;
}

function collectBlocksText(blocks: DocAiBlock[] | undefined): string[] {
  if (!Array.isArray(blocks) || blocks.length === 0) return [];
  return blocks
    .slice()
    .sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0))
    .map((block) => (block.markdown ?? block.text ?? block.content ?? "").trim())
    .filter(Boolean);
}

function extractTextFromResults(data: DocAiResultsResponse): string {
  const parts: string[] = [];

  if (typeof data.markdown === "string" && data.markdown.trim()) {
    parts.push(data.markdown.trim());
  } else if (typeof data.text === "string" && data.text.trim()) {
    parts.push(data.text.trim());
  }

  if (Array.isArray(data.documents)) {
    for (const doc of data.documents) {
      if (typeof doc.markdown === "string" && doc.markdown.trim()) {
        parts.push(doc.markdown.trim());
      } else if (typeof doc.text === "string" && doc.text.trim()) {
        parts.push(doc.text.trim());
      }
      if (Array.isArray(doc.pages)) {
        for (const page of doc.pages) {
          if (typeof page.markdown === "string" && page.markdown.trim()) {
            parts.push(page.markdown.trim());
          } else if (typeof page.text === "string" && page.text.trim()) {
            parts.push(page.text.trim());
          } else {
            parts.push(...collectBlocksText(page.blocks));
          }
        }
      }
    }
  }

  if (parts.length === 0 && Array.isArray(data.pages)) {
    for (const page of data.pages) {
      if (typeof page.markdown === "string" && page.markdown.trim()) {
        parts.push(page.markdown.trim());
      } else if (typeof page.text === "string" && page.text.trim()) {
        parts.push(page.text.trim());
      } else {
        parts.push(...collectBlocksText(page.blocks));
      }
    }
  }

  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function parseCartScreenshot(
  file: File,
  languageBcp47 = "en-IN"
): Promise<string> {
  const formData = new FormData();
  formData.append("file", file, file.name || "cart-screenshot.png");
  formData.append("output_format", "md");
  formData.append("language", languageBcp47);

  const submitRes = await sarvamFetch(
    "/doc-ai/v1/job/parse",
    {
      method: "POST",
      body: formData,
    },
    { step: "Document AI", timeoutMs: 20_000 }
  );

  const submitData = (await submitRes.json()) as DocAiSubmitResponse;
  const jobId = submitData.job_id?.trim();
  if (!jobId) {
    throw new SarvamApiError(
      "Document AI",
      "Document AI did not return a job_id for the uploaded screenshot.",
      502
    );
  }

  const deadline = Date.now() + MAX_POLL_WAIT_MS;
  let status = (submitData.status ?? "pending").toLowerCase();

  while (status !== "completed" && status !== "partially_completed") {
    if (status === "failed" || status === "rejected") {
      throw new SarvamApiError(
        "Document AI",
        `Screenshot parse job ended with status "${status}".`,
        502
      );
    }

    if (Date.now() >= deadline) {
      throw new SarvamApiError(
        "Document AI",
        "Screenshot parsing took too long. Enter the item and price manually or retry.",
        504
      );
    }

    const statusRes = await sarvamFetch(
      `/doc-ai/v1/job/${encodeURIComponent(jobId)}/status`,
      { method: "GET" },
      { step: "Document AI status", timeoutMs: 10_000 }
    );

    const statusData = (await statusRes.json()) as DocAiStatusResponse;
    status = (statusData.status ?? "").toLowerCase();

    if (status === "completed" || status === "partially_completed") break;
    if (status === "failed" || status === "rejected") {
      throw new SarvamApiError(
        "Document AI",
        statusData.error || `Screenshot parse job ${status}.`,
        502
      );
    }

    const waitMs = Math.min(
      parseRetryAfterMs(statusRes.headers.get("retry-after")),
      Math.max(0, deadline - Date.now())
    );
    if (waitMs > 0) await sleep(waitMs);
  }

  const resultsRes = await sarvamFetch(
    `/doc-ai/v1/job/${encodeURIComponent(jobId)}/results`,
    { method: "GET" },
    { step: "Document AI results", timeoutMs: 15_000 }
  );

  const rawText = await resultsRes.text();
  let parsedText = "";

  try {
    const json = JSON.parse(rawText) as DocAiResultsResponse;
    parsedText = extractTextFromResults(json);
  } catch {
    parsedText = rawText.trim();
  }

  if (!parsedText) {
    throw new SarvamApiError(
      "Document AI",
      "No readable text was found in the cart screenshot.",
      422
    );
  }

  return parsedText;
}

function isNoiseLine(line: string): boolean {
  if (line.length < 4 || line.length > 90) return true;
  // Must contain at least two letters (skips clocks, prices, table dividers, symbols).
  const letterCount = (line.match(/\p{L}/gu) ?? []).length;
  if (letterCount < 2) return true;

  // Timestamps / clocks (e.g., "8:25", "12:30 PM").
  if (/^\d{1,2}:\d{2}(?:\s*(?:am|pm))?$/i.test(line)) return true;
  // Battery percentages (e.g., "85%").
  if (/^\d{1,3}%$/.test(line)) return true;
  // Pure price lines (e.g., "₹649", "Rs. 1,299").
  if (/^(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d{1,2})?$/i.test(line)) return true;
  // Status-bar lines combining clocks, battery, signal, network, carrier, or speeds.
  if (
    /^(?:\d{1,2}:\d{2}(?:\s*(?:am|pm))?|\d{1,3}%|\d+(?:\.\d+)?\s*(?:kb|mb|b)\/s|5g\+?|4g\+?|3g|2g|lte|volte|vonr|vo\s*wifi|wi-?fi|jio|airtel|vodafone|vi|bsnl|sim\s*\d?|hd|nfc|•|·|\||\/|-|\s)+$/i.test(
      line
    )
  ) {
    return true;
  }
  // Network/carrier labels with extra punctuation (e.g., "Jio True 5G", "Airtel 5G").
  if (/^(?:jio|airtel|bsnl|vi)\s*(?:true\s*)?(?:5g|4g|lte|volte)\+?$/i.test(line)) {
    return true;
  }
  // Cart/app chrome labels rather than product names.
  if (
    /^(?:subtotal|total|grand total|to pay|delivery|taxes|gst|my cart|your cart|checkout|my bag|apply coupon|coupons|bill details|bill summary|order summary|price details|free delivery|place order|proceed to|pay now|deliver to|items in cart|view cart)\b/i.test(
      line
    ) ||
    /^(?:cart|bag|continue|search|address|back|menu|help|save|more|edit|home|shop|close|cancel|done)$/i.test(
      line
    )
  ) {
    return true;
  }
  // Very short single non-product tokens (e.g., "Add", "Qty", "OFF", "Pay").
  if (!/\s/.test(line) && line.length <= 3 && !/\d/.test(line)) return true;

  return false;
}

export function extractCartDetails(
  parsedText: string,
  fallbackItem: string,
  fallbackPrice: number
): { item: string; price: number } {
  const cleanItemFallback = fallbackItem.trim();
  const hasManualPrice = Number.isFinite(fallbackPrice) && fallbackPrice > 0;

  // Prefer explicit total/payable lines for price detection.
  let detectedPrice = hasManualPrice ? Math.round(fallbackPrice) : 0;
  if (!hasManualPrice && parsedText) {
    const totalMatch = parsedText.match(
      /(?:grand\s*total|to\s*pay|order\s*total|total\s*payable|subtotal|bill\s*total|total)[^\d₹]{0,20}(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i
    );
    const currencyMatches = Array.from(
      parsedText.matchAll(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/gi)
    )
      .map((m) => Number(m[1].replace(/,/g, "")))
      .filter((n) => Number.isFinite(n) && n >= 10 && n <= 1_000_000);

    if (totalMatch?.[1]) {
      const val = Number(totalMatch[1].replace(/,/g, ""));
      if (Number.isFinite(val) && val > 0) detectedPrice = Math.round(val);
    } else if (currencyMatches.length > 0) {
      detectedPrice = Math.round(Math.max(...currencyMatches));
    }
  }

  let detectedItem = cleanItemFallback;
  if (!detectedItem && parsedText) {
    const candidate = parsedText
      .split(/\r?\n/)
      .map((line) =>
        line
          .replace(/^[#*\-\s>|]+/, "")
          .replace(/\*\*|__|\|/g, " ")
          .replace(/\s+/g, " ")
          .trim()
      )
      .find((line) => !isNoiseLine(line));
    detectedItem = candidate ? candidate.slice(0, 80) : "Screenshot Cart Item";
  }

  return {
    item: detectedItem || "Cart Item",
    price: detectedPrice,
  };
}
