// ============================================================
// GrindHub — Lightweight Sliding-Window Rate Limiter (Serverless Safe)
// ============================================================

interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();

function pruneOldEntries(now: number, windowMs: number) {
  if (buckets.size < 256) return;
  for (const [key, bucket] of buckets.entries()) {
    const fresh = bucket.timestamps.filter((ts) => now - ts < windowMs);
    if (fresh.length === 0) {
      buckets.delete(key);
    } else {
      bucket.timestamps = fresh;
    }
  }
}

/**
 * Extracts a normalized client identifier from reverse-proxy headers for rate limiting.
 */
export function getClientRateLimitKey(request: Request, prefix: string): string {
  const forwardedFor = request.headers.get('x-forwarded-for');
  const realIp = request.headers.get('x-real-ip');
  const ip =
    (forwardedFor ? forwardedFor.split(',')[0]?.trim() : '') ||
    realIp?.trim() ||
    'unknown';
  return `${prefix}:${ip}`;
}

/**
 * Checks whether a caller exceeds `limit` requests inside `windowMs`.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  pruneOldEntries(now, windowMs);

  const existing = buckets.get(key);
  const fresh = existing ? existing.timestamps.filter((ts) => now - ts < windowMs) : [];

  if (fresh.length >= limit) {
    const oldest = fresh[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    buckets.set(key, { timestamps: fresh });
    return { allowed: false, retryAfterSec };
  }

  fresh.push(now);
  buckets.set(key, { timestamps: fresh });
  return { allowed: true, retryAfterSec: 0 };
}
