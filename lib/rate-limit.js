const BUCKETS = globalThis.__solscopeRateBuckets || new Map();
globalThis.__solscopeRateBuckets = BUCKETS;

function bucketKey(request, name) {
  const ip = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return `${name}:${ip}`;
}

export function rateLimitStatus(request, name, limit, windowMs) {
  const now = Date.now();
  const key = bucketKey(request, name);
  const current = BUCKETS.get(key);
  if (!current || current.resetAt <= now) {
    return { limit, remaining: limit, retryAfter: 0, resetAt: null };
  }
  const remaining = Math.max(0, limit - current.count);
  return {
    limit,
    remaining,
    retryAfter: remaining === 0 ? Math.max(1, Math.ceil((current.resetAt - now) / 1000)) : 0,
    resetAt: current.resetAt,
  };
}

export function enforceRateLimit(request, name, limit, windowMs) {
  const now = Date.now();
  const key = bucketKey(request, name);
  const current = BUCKETS.get(key);
  if (!current || current.resetAt <= now) {
    const resetAt = now + windowMs;
    BUCKETS.set(key, { count: 1, resetAt });
    return { allowed: true, limit, remaining: limit - 1, retryAfter: 0, resetAt };
  }
  if (current.count >= limit) {
    return { allowed: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)), resetAt: current.resetAt };
  }
  current.count += 1;
  if (BUCKETS.size > 5000) {
    for (const [keyToCheck, bucket] of BUCKETS) {
      if (bucket.resetAt <= now) BUCKETS.delete(keyToCheck);
    }
  }
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - current.count),
    retryAfter: current.count >= limit ? Math.max(1, Math.ceil((current.resetAt - now) / 1000)) : 0,
    resetAt: current.resetAt,
  };
}
