export const LIVE_COOLDOWN_MS = 10_000;
export const LIVE_HOURLY_LIMIT = 15;
const HOUR_WINDOW_MS = 60 * 60 * 1000;

interface ClientRecord {
  lastRequestAt: number;
  timestamps: number[];
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  reason?: string;
}

const clients = new Map<string, ClientRecord>();

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

function pruneOldRecords(now: number): void {
  if (clients.size < 250) return;
  for (const [ip, record] of clients.entries()) {
    if (now - record.lastRequestAt > HOUR_WINDOW_MS) {
      clients.delete(ip);
    }
  }
}

export function checkLiveRateLimit(ip: string, now = Date.now()): RateLimitResult {
  pruneOldRecords(now);

  const existing = clients.get(ip);
  const recentTimestamps = existing
    ? existing.timestamps.filter((ts) => now - ts < HOUR_WINDOW_MS)
    : [];

  if (existing && now - existing.lastRequestAt < LIVE_COOLDOWN_MS) {
    const remainingMs = LIVE_COOLDOWN_MS - (now - existing.lastRequestAt);
    const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
    return {
      allowed: false,
      retryAfterSeconds,
      reason: `Wait ${retryAfterSeconds}s before another live Sarvam check, or click Try Sample Cart for an unlimited free demo.`,
    };
  }

  if (recentTimestamps.length >= LIVE_HOURLY_LIMIT) {
    const oldest = recentTimestamps[0] ?? now;
    const remainingMs = HOUR_WINDOW_MS - (now - oldest);
    const retryAfterSeconds = Math.max(60, Math.ceil(remainingMs / 1000));
    const waitMinutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    return {
      allowed: false,
      retryAfterSeconds,
      reason: `Hourly live demo limit reached (${LIVE_HOURLY_LIMIT}/hr). Try again in ~${waitMinutes} min, or use Try Sample Cart for free.`,
    };
  }

  recentTimestamps.push(now);
  clients.set(ip, {
    lastRequestAt: now,
    timestamps: recentTimestamps,
  });

  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetRateLimitsForTest(): void {
  clients.clear();
}
