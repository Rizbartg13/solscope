import { fetchHourlyCandlesRange, fetchPoolLiquidity } from "./coingecko.js";
import { readPendingDecisionEvents, updateDecisionOutcome } from "./supabase.js";

const WINDOW_SECONDS = 24 * 60 * 60;
const LIQUIDITY_SNAPSHOT_TOLERANCE_SECONDS = 90 * 60;

function finite(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

function round(value, digits = 6) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function closeAtOrBefore(candles, timestamp) {
  return candles.filter((candle) => candle.timestamp + 3600 <= timestamp).at(-1) || null;
}

function unresolvedOutcome(event, now, reason, measurements = {}) {
  return {
    status: "unresolved",
    window_start_at: event.created_at,
    window_end_at: new Date(new Date(event.created_at).getTime() + WINDOW_SECONDS * 1000).toISOString(),
    resolved_at: new Date(now).toISOString(),
    ...measurements,
    missing: reason,
    source: "CoinGecko Onchain hourly OHLCV and pool reserve snapshot",
  };
}

function outcomeNote(outcome) {
  if (outcome.status !== "validated") {
    const actuals = [];
    if (finite(outcome.return_24h_pct)) actuals.push(`observed 24h return ${Number(outcome.return_24h_pct).toFixed(2)}%`);
    if (finite(outcome.max_drawdown_24h_pct)) actuals.push(`worst hourly drawdown ${Number(outcome.max_drawdown_24h_pct).toFixed(2)}%`);
    const prefix = actuals.length ? `${actuals.join(" and ")}; ` : "";
    return `Unresolved: ${prefix}${outcome.missing}. No missing value was estimated.`;
  }
  return `CoinGecko hourly OHLCV shows a ${Number(outcome.return_24h_pct).toFixed(2)}% 24h close-to-close return and ${Number(outcome.max_drawdown_24h_pct).toFixed(2)}% worst hourly drawdown; reserve liquidity changed by ${Number(outcome.liquidity_change_pct).toFixed(2)}% (Δ $${Number(outcome.liquidity_change_usd).toFixed(2)}).`;
}

function measureWindow(event, candles, endLiquidity, now) {
  const startMs = new Date(event.created_at).getTime();
  const endMs = startMs + WINDOW_SECONDS * 1000;
  const startSeconds = Math.floor(startMs / 1000);
  const endSeconds = Math.floor(endMs / 1000);
  const startCandle = closeAtOrBefore(candles, startSeconds);
  const endCandle = closeAtOrBefore(candles, endSeconds);
  const measurements = {};
  const missing = [];

  if (!startCandle || !endCandle || startCandle.close <= 0 || endCandle.timestamp <= startCandle.timestamp) {
    missing.push("CoinGecko hourly candles do not cover both completed close observations for the 24h window");
  } else {
    measurements.start_price_usd = startCandle.close;
    measurements.end_price_usd = endCandle.close;
    measurements.price_observation_start_at = new Date((startCandle.timestamp + 3600) * 1000).toISOString();
    measurements.price_observation_end_at = new Date((endCandle.timestamp + 3600) * 1000).toISOString();
    measurements.return_24h_pct = round((endCandle.close / startCandle.close - 1) * 100, 4);
    const lows = candles.filter((candle) => candle.timestamp >= startCandle.timestamp + 3600 && candle.timestamp <= endCandle.timestamp).map((candle) => candle.low);
    if (lows.length) measurements.max_drawdown_24h_pct = round((Math.min(...lows) / startCandle.close - 1) * 100, 4);
    else missing.push("no hourly low observations were available inside the 24h window");
  }

  const startLiquidity = Number(event.metrics?.liquidity_usd);
  const liquiditySnapshotAt = now / 1000;
  const closeToWindowEnd = Math.abs(liquiditySnapshotAt - endSeconds);
  if (endLiquidity !== null && Number.isFinite(startLiquidity) && startLiquidity >= 0 && closeToWindowEnd <= LIQUIDITY_SNAPSHOT_TOLERANCE_SECONDS) {
    measurements.liquidity_start_usd = round(startLiquidity, 4);
    measurements.liquidity_end_usd = round(endLiquidity, 4);
    measurements.liquidity_snapshot_at = new Date(now).toISOString();
    measurements.liquidity_change_usd = round(endLiquidity - startLiquidity, 4);
    measurements.liquidity_change_pct = startLiquidity > 0 ? round((endLiquidity / startLiquidity - 1) * 100, 4) : null;
  } else {
    missing.push("a CoinGecko reserve_in_usd snapshot aligned to the 24h endpoint is unavailable");
  }

  const complete = finite(measurements.return_24h_pct)
    && finite(measurements.max_drawdown_24h_pct)
    && finite(measurements.liquidity_change_usd)
    && finite(measurements.liquidity_change_pct);
  return {
    status: complete ? "validated" : "unresolved",
    window_start_at: event.created_at,
    window_end_at: new Date(endMs).toISOString(),
    resolved_at: new Date(now).toISOString(),
    ...measurements,
    missing: complete ? [] : missing,
    source: "CoinGecko Onchain hourly OHLCV and pool reserve snapshot",
  };
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const output = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      output[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return output;
}

export async function settleDueOutcomes(now = Date.now()) {
  const cutoff = new Date(now - WINDOW_SECONDS * 1000).toISOString();
  const pending = await readPendingDecisionEvents(cutoff);
  const groups = new Map();
  for (const event of pending) {
    if (!groups.has(event.pool_address)) groups.set(event.pool_address, []);
    groups.get(event.pool_address).push(event);
  }

  let validated = 0;
  let unresolved = 0;
  let retried = 0;
  let processed = 0;
  await mapWithConcurrency([...groups.entries()], 4, async ([address, events]) => {
    const starts = events.map((event) => Math.floor(new Date(event.created_at).getTime() / 1000));
    const ends = starts.map((start) => start + WINDOW_SECONDS);
    let candles = [];
    let candleError = null;
    try {
      candles = await fetchHourlyCandlesRange(address, Math.min(...starts) - 7200, Math.max(...ends) + 3600);
    } catch (error) {
      candleError = error;
    }

    const liquidityRelevant = events.some((event, index) => Math.abs(now / 1000 - ends[index]) <= LIQUIDITY_SNAPSHOT_TOLERANCE_SECONDS);
    let endLiquidity = null;
    let liquidityError = null;
    if (liquidityRelevant) {
      try {
        endLiquidity = await fetchPoolLiquidity(address);
      } catch (error) {
        liquidityError = error;
      }
    }

    const transient = (error) => error && (error.status === 429 || error.status === 502 || error.status === 503 || error.status >= 500);
    if (transient(candleError) || transient(liquidityError)) {
      retried += events.length;
      return;
    }

    for (const event of events) {
      let outcome;
      if (candleError) {
        outcome = unresolvedOutcome(event, now, "CoinGecko hourly OHLCV is unavailable for this pool (it may be delisted or outside the available history)");
      } else {
        outcome = measureWindow(event, candles, endLiquidity, now);
        if (liquidityError && outcome.status !== "validated") {
          outcome.missing = [...new Set([...(Array.isArray(outcome.missing) ? outcome.missing : [outcome.missing]), "CoinGecko could not return the 24h reserve snapshot (pool may be delisted)"])];
        }
        if (outcome.status !== "validated" && Array.isArray(outcome.missing)) outcome.missing = outcome.missing.join("; ");
      }
      const note = outcomeNote(outcome);
      try {
        const saved = await updateDecisionOutcome(event.id, outcome, note);
        if (saved.length) {
          processed += 1;
          if (outcome.status === "validated") validated += 1;
          else unresolved += 1;
        }
      } catch (error) {
        if (transient(error)) retried += 1;
        else throw error;
      }
    }
  });

  return { candidates: pending.length, processed, validated, unresolved, retried };
}
