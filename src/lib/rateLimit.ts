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

export interface RateLimitOptions {
  bucket?: string;
  cooldownMs?: number;
  hourlyLimit?: number;
}

export function checkLiveRateLimit(
  ip: string,
  now = Date.now(),
  options: RateLimitOptions = {}
): RateLimitResult {
  pruneOldRecords(now);

  const bucket = options.bucket ?? "evaluate";
  const cooldownMs = options.cooldownMs ?? LIVE_COOLDOWN_MS;
  const hourlyLimit = options.hourlyLimit ?? LIVE_HOURLY_LIMIT;
  const key = `${bucket}:${ip}`;

  const existing = clients.get(key);
  const recentTimestamps = existing
    ? existing.timestamps.filter((ts) => now - ts < HOUR_WINDOW_MS)
    : [];

  if (existing && now - existing.lastRequestAt < cooldownMs) {
    const remainingMs = cooldownMs - (now - existing.lastRequestAt);
    const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
    return {
      allowed: false,
      retryAfterSeconds,
      reason:
        bucket === "translate"
          ? `Please wait ${retryAfterSeconds}s before translating again.`
          : bucket === "transliterate"
            ? `Please wait ${retryAfterSeconds}s before transliterating again.`
            : bucket === "alternatives"
              ? `Please wait ${retryAfterSeconds}s before fetching alternatives again.`
              : bucket === "dictate"
                ? `Please wait ${retryAfterSeconds}s before dictating again.`
                : bucket === "voice-clone-create"
                  ? `Please wait ${retryAfterSeconds}s before creating another cloned voice.`
                  : bucket === "voice-clone-speak"
                    ? `Please wait ${retryAfterSeconds}s before replaying with your cloned voice.`
                    : bucket === "live-call"
                      ? `Please wait ${retryAfterSeconds}s before sending your next live turn.`
                      : `Please wait ${retryAfterSeconds}s before checking another cart, or try an example above.`,
    };
  }

  if (recentTimestamps.length >= hourlyLimit) {
    const oldest = recentTimestamps[0] ?? now;
    const remainingMs = HOUR_WINDOW_MS - (now - oldest);
    const retryAfterSeconds = Math.max(60, Math.ceil(remainingMs / 1000));
    const waitMinutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    return {
      allowed: false,
      retryAfterSeconds,
      reason:
        bucket === "translate"
          ? `You've reached the hourly translation limit (${hourlyLimit}/hr). Try again in ~${waitMinutes} min.`
          : bucket === "transliterate"
            ? `You've reached the hourly transliteration limit (${hourlyLimit}/hr). Try again in ~${waitMinutes} min.`
            : bucket === "alternatives"
              ? `You've reached the hourly alternatives limit (${hourlyLimit}/hr). Try again in ~${waitMinutes} min.`
              : bucket === "dictate"
                ? `You've reached the hourly voice entry limit (${hourlyLimit}/hr). Try again in ~${waitMinutes} min.`
                : bucket === "voice-clone-create"
                  ? `You've reached the hourly voice cloning limit (${hourlyLimit}/hr). Try again in ~${waitMinutes} min.`
                  : bucket === "voice-clone-speak"
                    ? `You've reached the hourly cloned voice playback limit (${hourlyLimit}/hr). Try again in ~${waitMinutes} min.`
                    : bucket === "live-call"
                      ? `You've reached the hourly live call limit (${hourlyLimit}/hr). Try again in ~${waitMinutes} min.`
                      : `You've reached the hourly check limit (${hourlyLimit}/hr). Try again in ~${waitMinutes} min, or explore an example above.`,
    };
  }

  recentTimestamps.push(now);
  clients.set(key, {
    lastRequestAt: now,
    timestamps: recentTimestamps,
  });

  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetRateLimitsForTest(): void {
  clients.clear();
}
