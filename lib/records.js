import { appendDecisionEvents } from "./supabase.js";

export async function recordScreening(pools, origin = "manual") {
  const screeningId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const events = pools.map((pool) => ({
    created_at: createdAt,
    pool_address: pool.address,
    pool_name: pool.name,
    dex_name: pool.dexName,
    decision: pool.decision,
    reason: pool.reason,
    origin,
    metrics: {
      price_usd: pool.priceUsd,
      liquidity_usd: pool.liquidityUsd,
      volume_24h_usd: pool.volume24hUsd,
      change_24h_pct: pool.change24hPct,
      base_symbol: pool.baseSymbol,
      quote_symbol: pool.quoteSymbol,
      base_token_address: pool.baseTokenAddress,
      base_token_decimals: pool.baseTokenDecimals,
      donchian: pool.donchian,
      atr: pool.atr,
      sizing: pool.sizing,
      costs: pool.costs,
      setup_score: pool.setupScore,
      score_version: "v1",
      candles_count: pool.candlesCount,
      screening_id: screeningId,
      origin,
    },
    outcome: null,
    outcome_note: null,
  }));
  return appendDecisionEvents(events);
}

export async function recordOutcome({ poolAddress, poolName, dexName, outcome, note, sourceDecisionId }) {
  const labels = { active: "Pool remains active", dead: "Pool marked dead / unavailable", rug: "Pool marked rug", recovered: "Pool marked recovered" };
  const normalizedNote = String(note || "").trim().slice(0, 500);
  const event = {
    created_at: new Date().toISOString(),
    pool_address: poolAddress,
    pool_name: poolName,
    dex_name: dexName,
    decision: "outcome",
    reason: `${labels[outcome]}${normalizedNote ? `: ${normalizedNote}` : "."}`,
    metrics: { source_decision_id: sourceDecisionId || null },
    origin: "manual",
    outcome: { status: "manual", type: outcome },
    outcome_note: normalizedNote || null,
  };
  const rows = await appendDecisionEvents([event]);
  return rows[0];
}
