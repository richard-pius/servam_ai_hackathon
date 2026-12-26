import { NextRequest, NextResponse } from "next/server";
import { checkLiveRateLimit, getClientIp } from "@/lib/rateLimit";
import { buildMockAlternatives } from "@/lib/samples";
import { getSarvamApiKey, SarvamApiError } from "@/lib/sarvam/client";
import { generateCheaperAlternatives } from "@/lib/sarvam/tokenFactory";
import { PrismCategory } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Couldn't read that request. Please try again." },
      { status: 400 }
    );
  }

  const item = typeof body.item === "string" ? body.item.trim() : "";
  const rawPrice = Number(body.price);
  const price = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice) : 0;
  const category =
    typeof body.category === "string"
      ? (body.category as PrismCategory)
      : undefined;

  if (!item) {
    return NextResponse.json(
      { error: "Item name is required to find alternatives." },
      { status: 400 }
    );
  }

  const mockMode = (process.env.MOCK_MODE ?? "true").toLowerCase() === "true";
  if (mockMode) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    return NextResponse.json(
      {
        alternatives: buildMockAlternatives(item, price),
        modelUsed: "mock",
      },
      { status: 200 }
    );
  }

  try {
    getSarvamApiKey();
  } catch (err) {
    console.error("[/api/alternatives]", {
      stage: "config",
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Suggestions are temporarily unavailable. Please try again shortly." },
      { status: 500 }
    );
  }

  const limit = checkLiveRateLimit(getClientIp(req.headers), Date.now(), {
    bucket: "alternatives",
    cooldownMs: 3_000,
    hourlyLimit: 30,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { error: limit.reason ?? "Please wait a moment before trying again." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  try {
    const result = await generateCheaperAlternatives({ item, price, category });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof SarvamApiError) {
      console.error("[/api/alternatives]", {
        stage: err.step,
        status: err.status,
        message: err.userMessage,
      });
    } else {
      console.error("[/api/alternatives]", {
        stage: "Token Factory",
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const status = err instanceof SarvamApiError ? err.status : 502;
    const message =
      status === 429
        ? "Too many requests right now — please wait a few seconds."
        : status === 504
          ? "Finding alternatives took too long — please try again."
          : "Couldn't generate cheaper alternatives right now. Please try again.";

    return NextResponse.json({ error: message }, { status });
  }
}
