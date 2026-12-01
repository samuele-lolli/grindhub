// ============================================================
// GrindHub — Lightweight Sliding-Window Rate Limiter (Per-Isolate Edge Guard)
//
// Architectural note:
// In serverless deployments (e.g. Vercel Functions), this in-memory Map enforces
// per-isolate burst throttling on Next.js route handlers (`/auth/callback` and
// `/api/user/delete`). Persistent cross-instance rate limits on user-generated
// writes are enforced directly inside PostgreSQL triggers (`enforce_social_post_integrity`,
// `enforce_social_comment_guard`, `enforce_content_report_guard`) and Supabase Auth.
// ============================================================

interface RateLimitBucket {
  timestamps: number[];
}

const MAX_BUCKETS = 2048;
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
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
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
