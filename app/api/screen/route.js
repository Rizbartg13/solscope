import { NextResponse } from "next/server";
import { fetchSolanaPools } from "../../../lib/coingecko.js";
import { analyzePool } from "../../../lib/risk.js";
import { recordScreening } from "../../../lib/records.js";
import { hasDecisionStore, readDecisionEvents } from "../../../lib/supabase.js";
import { enforceRateLimit, rateLimitStatus } from "../../../lib/rate-limit.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function poolFromEvent(event) {
  const metrics = event.metrics || {};
  const symbols = String(event.pool_name || "? / ?").split("/").map((value) => value.trim());
  return {
    address: event.pool_address,
    name: event.pool_name,
    dexName: event.dex_name,
    baseSymbol: metrics.base_symbol || symbols[0] || "—",
    quoteSymbol: metrics.quote_symbol || symbols[1] || "—",
    baseTokenAddress: metrics.base_token_address || null,
    baseTokenDecimals: metrics.base_token_decimals ?? null,
    priceUsd: metrics.price_usd,
    liquidityUsd: metrics.liquidity_usd,
    volume24hUsd: metrics.volume_24h_usd,
    change24hPct: metrics.change_24h_pct,
    donchian: metrics.donchian,
    atr: metrics.atr,
    sizing: metrics.sizing,
    costs: metrics.costs,
    setupScore: metrics.setup_score,
    candlesCount: metrics.candles_count,
    decision: event.decision,
    reason: event.reason,
  };
}

async function latestScreening() {
  try {
    const events = await readDecisionEvents({ limit: 100 });
    const latest = events.find((event) => event.decision !== "outcome");
    if (!latest) return null;
    const screeningId = latest.metrics?.screening_id;
    const matched = screeningId
      ? events.filter((event) => event.metrics?.screening_id === screeningId && event.decision !== "outcome")
      : events.filter((event) => event.created_at === latest.created_at && event.decision !== "outcome");
    return {
      screenedAt: latest.created_at,
      origin: latest.origin || latest.metrics?.origin || "manual",
      pools: matched.map(poolFromEvent),
    };
  } catch {
    return null;
  }
}

export async function GET(request) {
  const limit = rateLimitStatus(request, "screen", 3, 10 * 60 * 1000);
  const lastScreen = hasDecisionStore() ? await latestScreening() : null;
  return NextResponse.json({ ...limit, lastScreen }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request) {
  const rate = enforceRateLimit(request, "screen", 3, 10 * 60 * 1000);
  if (!rate.allowed) {
    const lastScreen = hasDecisionStore() ? await latestScreening() : null;
    return NextResponse.json({
      error: "Screening rate limit reached. Try again when the countdown ends.",
      retryAfter: rate.retryAfter,
      remaining: rate.remaining,
      limit: rate.limit,
      resetAt: rate.resetAt,
      lastScreen,
    }, { status: 429, headers: { "Retry-After": String(rate.retryAfter), "Cache-Control": "no-store" } });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  try {
    if (!hasDecisionStore()) {
      return NextResponse.json({ error: "Decision log is not configured. Add SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and run supabase/schema.sql before screening." }, { status: 503 });
    }
    await readDecisionEvents({ limit: 1 });
    const { pools: marketPools, targetDexCount, universeSource, universeNote, candidateCount } = await fetchSolanaPools({ origin: "manual" });
    const settings = { equityUsd: body?.equityUsd, riskPercent: body?.riskPercent };
    const pools = marketPools.map((pool) => analyzePool(pool, settings));
    await recordScreening(pools, "manual");
    const currentLimit = rateLimitStatus(request, "screen", 3, 10 * 60 * 1000);
    return NextResponse.json({
      pools,
      screenedAt: new Date().toISOString(),
      count: pools.length,
      targetDexCount,
      candidateCount,
      universeSource,
      remaining: currentLimit.remaining,
      retryAfter: currentLimit.retryAfter,
      resetAt: currentLimit.resetAt,
      note: universeNote || (targetDexCount < pools.length ? `CoinGecko returned ${targetDexCount} Raydium/Orca/Meteora pools from ${candidateCount} candidates; other Solana pools fill remaining rows and are labeled by DEX.` : null),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 500;
    return NextResponse.json({ error: error.message || "Screening failed." }, { status });
  }
}
