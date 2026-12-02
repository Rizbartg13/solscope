const DONCHIAN_PERIOD = 20;
const ATR_PERIOD = 14;
const STOP_ATR_MULTIPLE = 2;
const FALLBACK_FEE_BPS = 30;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function round(value, digits = 4) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function feeFromName(name) {
  const match = String(name || "").match(/(\d+(?:\.\d+)?)\s*%/);
  return match ? Number(match[1]) * 100 : null;
}

function averageTrueRange(candles, period) {
  if (candles.length < period + 1) return null;
  const sample = candles.slice(-(period + 1));
  const ranges = [];
  for (let index = 1; index < sample.length; index += 1) {
    const current = sample[index];
    const previousClose = sample[index - 1].close;
    ranges.push(Math.max(current.high - current.low, Math.abs(current.high - previousClose), Math.abs(current.low - previousClose)));
  }
  return ranges.reduce((sum, value) => sum + value, 0) / ranges.length;
}

export function analyzePool(pool, settings) {
  const candles = Array.isArray(pool.candles) ? pool.candles : [];
  const equityUsd = clamp(Number(settings.equityUsd) || 10000, 100, 100000000);
  const riskPercent = clamp(Number(settings.riskPercent) || 1, 0.1, 5);
  const riskBudgetUsd = equityUsd * riskPercent / 100;
  const price = pool.priceUsd;
  const liquidityUsd = pool.liquidityUsd;

  if (!Number.isFinite(price) || price <= 0 || candles.length < DONCHIAN_PERIOD + 1) {
    return {
      ...pool,
      candlesCount: candles.length,
      donchian: null,
      atr: null,
      sizing: { equityUsd: round(equityUsd, 2), riskPercent: round(riskPercent, 2), riskBudgetUsd: round(riskBudgetUsd, 2), riskUsd: null, positionUsd: null, stopDistanceUsd: null, stopAtrMultiple: STOP_ATR_MULTIPLE },
      costs: estimateCosts(pool, null, liquidityUsd),
      setupScore: null,
      decision: !Number.isFinite(liquidityUsd) || liquidityUsd < 250000 ? "flag" : "skip",
      reason: `${!Number.isFinite(liquidityUsd) || liquidityUsd < 250000 ? `Liquidity ${formatUsd(liquidityUsd)} is below the $250,000 screening floor. ` : ""}Insufficient hourly history for a ${DONCHIAN_PERIOD}-bar Donchian channel and ${ATR_PERIOD}-bar ATR (${candles.length}/${DONCHIAN_PERIOD + 1} candles). No signal score is fabricated.`, 
    };
  }

  const channel = candles.slice(-(DONCHIAN_PERIOD + 1), -1);
  const upper = Math.max(...channel.map((candle) => candle.high));
  const lower = Math.min(...channel.map((candle) => candle.low));
  const range = upper - lower;
  const positionPct = range > 0 ? clamp(((price - lower) / range) * 100, 0, 100) : 50;
  const breakout = price > upper ? "breakout_up" : price < lower ? "breakout_down" : "inside_channel";
  const atrUsd = averageTrueRange(candles, ATR_PERIOD);
  const atrPct = atrUsd === null ? null : atrUsd / price * 100;
  const donchianScore = positionPct;
  const atrRiskScore = atrPct === null ? null : clamp(100 - atrPct * 10, 0, 100);
  const setupScore = atrRiskScore === null ? null : 0.65 * donchianScore + 0.35 * atrRiskScore;
  const stopDistanceUsd = atrUsd === null ? null : atrUsd * STOP_ATR_MULTIPLE;
  const stopFraction = stopDistanceUsd && price > 0 ? stopDistanceUsd / price : null;
  const uncappedPositionUsd = stopFraction && stopFraction > 0 ? riskBudgetUsd / stopFraction : null;
  const positionUsd = Number.isFinite(uncappedPositionUsd) ? Math.min(equityUsd, uncappedPositionUsd) : null;
  const actualRiskUsd = positionUsd !== null && stopFraction !== null ? positionUsd * stopFraction : null;
  const sizing = {
    equityUsd: round(equityUsd, 2),
    riskPercent: round(riskPercent, 2),
    riskBudgetUsd: round(riskBudgetUsd, 2),
    riskUsd: round(actualRiskUsd, 2),
    positionUsd: round(positionUsd, 2),
    stopDistanceUsd: round(stopDistanceUsd, 8),
    stopAtrMultiple: STOP_ATR_MULTIPLE,
    baseUnits: positionUsd ? round(positionUsd / price, 8) : null,
  };
  const costs = estimateCosts(pool, positionUsd, liquidityUsd);
  let decision = "skip";
  let reason;

  if (!Number.isFinite(liquidityUsd) || liquidityUsd <= 0 || liquidityUsd < 250000) {
    decision = "flag";
    reason = `Liquidity ${formatUsd(liquidityUsd)} is below the $250,000 screening floor; the pool is flagged before any setup signal.`;
  } else if (costs.totalPct !== null && costs.totalPct > 1) {
    decision = "flag";
    reason = `Estimated fee plus price impact is ${costs.totalPct.toFixed(2)}% of the sized position, above the 1.00% cost guardrail.`;
  } else if (breakout === "breakout_up" && atrPct !== null && atrPct <= 7.5) {
    decision = "watch";
    reason = `Price ${formatUsd(price)} is above the 20-hour Donchian high ${formatUsd(upper)}; ATR(14) is ${atrPct.toFixed(2)}% and the 2×ATR size models a ${formatUsd(actualRiskUsd)} stop loss against a ${formatUsd(riskBudgetUsd)} risk budget.`;
  } else if (breakout === "breakout_up" && atrPct > 7.5) {
    decision = "flag";
    reason = `Upward Donchian breakout, but ATR(14) is ${atrPct.toFixed(2)}%, above the 7.50% volatility guardrail; size only after review.`;
  } else if (breakout === "breakout_down") {
    decision = "flag";
    reason = `Price ${formatUsd(price)} is below the 20-hour Donchian low ${formatUsd(lower)}; downside breakdown is flagged, not treated as a long entry.`;
  } else {
    reason = `No 20-hour Donchian breakout (channel ${formatUsd(lower)}–${formatUsd(upper)}); ATR(14) is ${atrPct === null ? "unavailable" : `${atrPct.toFixed(2)}%`}, so this pool is skipped for now.`;
  }

  return {
    ...pool,
    candlesCount: candles.length,
    donchian: { period: DONCHIAN_PERIOD, upper: round(upper, 10), lower: round(lower, 10), positionPct: round(positionPct, 2), state: breakout, score: round(donchianScore, 1) },
    atr: { period: ATR_PERIOD, usd: round(atrUsd, 10), pct: round(atrPct, 4), riskScore: round(atrRiskScore, 1), band: atrPct < 2 ? "low" : atrPct < 5 ? "elevated" : "high" },
    sizing,
    costs,
    setupScore: round(setupScore, 1),
    decision,
    reason,
  };
}

function estimateCosts(pool, positionUsd, liquidityUsd) {
  const parsedFee = feeFromName(pool.name);
  const feeBps = pool.feeBps ?? parsedFee ?? FALLBACK_FEE_BPS;
  const feeSource = pool.feeSource || (parsedFee === null ? "assumed 30 bps fallback" : "fee tier parsed from CoinGecko pool name");
  const tradeUsd = Number.isFinite(positionUsd) && positionUsd > 0 ? positionUsd : null;
  const slippageBps = tradeUsd !== null && Number.isFinite(liquidityUsd) && liquidityUsd > 0
    ? tradeUsd / (liquidityUsd / 2 + tradeUsd) * 10000
    : null;
  const feeUsd = tradeUsd === null ? null : tradeUsd * feeBps / 10000;
  const slippageUsd = slippageBps === null ? null : tradeUsd * slippageBps / 10000;
  const totalUsd = feeUsd === null || slippageUsd === null ? null : feeUsd + slippageUsd;
  return {
    tradeUsd: round(tradeUsd, 2),
    feeBps: round(feeBps, 2),
    feeUsd: round(feeUsd, 4),
    feeSource,
    slippageBps: round(slippageBps, 2),
    slippageUsd: round(slippageUsd, 4),
    totalUsd: round(totalUsd, 4),
    totalPct: tradeUsd !== null && totalUsd !== null ? round(totalUsd / tradeUsd * 100, 4) : null,
    slippageModel: "constant-product approximation using CoinGecko reserve_in_usd and 50/50 reserves",
  };
}

function formatUsd(value) {
  return Number.isFinite(value) ? `$${value.toLocaleString("en-US", { maximumFractionDigits: value < 1 ? 6 : 2 })}` : "unavailable";
}
