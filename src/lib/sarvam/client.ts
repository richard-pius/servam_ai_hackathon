export const SARVAM_BASE_URL = "https://api.sarvam.ai";

export class SarvamApiError extends Error {
  readonly status: number;
  readonly step: string;
  readonly userMessage: string;

  constructor(step: string, userMessage: string, status = 502) {
    super(`[${step}] ${userMessage}`);
    this.name = "SarvamApiError";
    this.step = step;
    this.userMessage = userMessage;
    this.status = status;
  }
}

export function getSarvamApiKey(): string {
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) {
    throw new SarvamApiError(
      "config",
      "SARVAM_API_KEY is missing on the server. Add it to .env.local or switch back to MOCK_MODE=true.",
      500
    );
  }
  return key;
}

interface SarvamFetchOptions {
  step: string;
  timeoutMs?: number;
}

function summarizeErrorBody(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return "";
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: string } | string;
      message?: string;
      detail?: string;
    };
    if (typeof parsed.error === "string") return parsed.error.slice(0, 180);
    if (parsed.error && typeof parsed.error.message === "string") {
      return parsed.error.message.slice(0, 180);
    }
    if (typeof parsed.message === "string") return parsed.message.slice(0, 180);
    if (typeof parsed.detail === "string") return parsed.detail.slice(0, 180);
  } catch {
    // Non-JSON error body.
  }
  return trimmed.replace(/\s+/g, " ").slice(0, 180);
}

export async function sarvamFetch(
  path: string,
  init: RequestInit,
  options: SarvamFetchOptions
): Promise<Response> {
  const apiKey = getSarvamApiKey();
  const timeoutMs = options.timeoutMs ?? 20_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = new Headers(init.headers);
  headers.set("api-subscription-key", apiKey);

  try {
    const url = path.startsWith("http") ? path : `${SARVAM_BASE_URL}${path}`;
    const response = await fetch(url, {
      ...init,
      headers,
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      const detail = summarizeErrorBody(errBody);
      throw new SarvamApiError(
        options.step,
        detail
          ? `Sarvam ${options.step} failed (HTTP ${response.status}): ${detail}`
          : `Sarvam ${options.step} failed (HTTP ${response.status}).`,
        response.status >= 400 && response.status < 500 ? response.status : 502
      );
    }

    return response;
  } catch (err) {
    if (err instanceof SarvamApiError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new SarvamApiError(
        options.step,
        `Sarvam ${options.step} timed out after ${Math.round(timeoutMs / 1000)}s.`,
        504
      );
    }
    throw new SarvamApiError(
      options.step,
      `Network error while calling Sarvam ${options.step}.`,
      502
    );
  } finally {
    clearTimeout(timer);
  }
}
