const BUCKETS = globalThis.__solscopeRateBuckets || new Map();
globalThis.__solscopeRateBuckets = BUCKETS;

export function enforceRateLimit(request, name, limit, windowMs) {
  const now = Date.now();
  const ip = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const key = `${name}:${ip}`;
  const current = BUCKETS.get(key);
  if (!current || current.resetAt <= now) {
    BUCKETS.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0 };
  }
  if (current.count >= limit) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
  }
  current.count += 1;
  if (BUCKETS.size > 5000) {
    for (const [bucketKey, bucket] of BUCKETS) {
      if (bucket.resetAt <= now) BUCKETS.delete(bucketKey);
    }
  }
  return { allowed: true, retryAfter: 0 };
}
