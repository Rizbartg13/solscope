const METRICS = [
  ["return", "return_24h_pct"],
  ["drawdown", "max_drawdown_24h_pct"],
  ["liquidityUsd", "liquidity_change_usd"],
  ["liquidityPct", "liquidity_change_pct"],
];

function numeric(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

export function outcomeData(event) {
  const value = event?.outcome;
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" ? parsed : { status: "manual", type: value };
    } catch {
      return { status: "manual", type: value };
    }
  }
  return null;
}

export function isEligibleDecision(event) {
  const metrics = event?.metrics || {};
  return numeric(metrics.liquidity_usd) && Number(metrics.liquidity_usd) >= 250000
    && numeric(metrics.candles_count) && Number(metrics.candles_count) >= 21
    && numeric(metrics.price_usd) && Number(metrics.price_usd) > 0;
}

export function decisionCategory(event) {
  if (event?.decision !== "flag") return event?.decision || "unknown";
  const reason = String(event.reason || "");
  const metrics = event.metrics || {};
  const isRuleFlag = /below the \$250,000 screening floor|insufficient hourly history/i.test(reason)
    || !numeric(metrics.liquidity_usd) || Number(metrics.liquidity_usd) < 250000
    || !numeric(metrics.candles_count) || Number(metrics.candles_count) < 21;
  return isRuleFlag ? "flag_rule" : "flag_model";
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function groupMetrics(rows) {
  const byPool = new Map();
  for (const row of rows) {
    const outcome = outcomeData(row);
    if (outcome?.status !== "validated") continue;
    const address = row.pool_address || row.id;
    if (!byPool.has(address)) byPool.set(address, Object.fromEntries(METRICS.map(([key]) => [key, []])));
    const bucket = byPool.get(address);
    for (const [key, field] of METRICS) {
      if (numeric(outcome[field])) bucket[key].push(Number(outcome[field]));
    }
  }

  const values = {};
  for (const [key] of METRICS) {
    const perPool = [...byPool.values()].map((pool) => median(pool[key])).filter((value) => value !== null);
    values[key] = { median: median(perPool), n: perPool.length };
  }
  return {
    pools: new Set(rows.map((row) => row.pool_address).filter(Boolean)).size,
    validatedPools: byPool.size,
    values,
  };
}

function pearson(points) {
  if (points.length < 2) return null;
  const meanX = points.reduce((sum, item) => sum + item.x, 0) / points.length;
  const meanY = points.reduce((sum, item) => sum + item.y, 0) / points.length;
  let numerator = 0;
  let sumX = 0;
  let sumY = 0;
  for (const point of points) {
    const x = point.x - meanX;
    const y = point.y - meanY;
    numerator += x * y;
    sumX += x * x;
    sumY += y * y;
  }
  const denominator = Math.sqrt(sumX * sumY);
  return denominator ? numerator / denominator : null;
}

function weightEvaluations(rows) {
  const weights = [[50, 50], [65, 35], [80, 20]];
  return weights.map(([donchianWeight, atrWeight]) => {
    const pools = new Map();
    for (const row of rows) {
      const outcome = outcomeData(row);
      const donchian = row.metrics?.donchian?.score;
      const atr = row.metrics?.atr?.riskScore;
      if (outcome?.status !== "validated" || !numeric(donchian) || !numeric(atr) || !numeric(outcome.return_24h_pct)) continue;
      const address = row.pool_address || row.id;
      if (!pools.has(address)) pools.set(address, []);
      pools.get(address).push({
        score: (Number(donchian) * donchianWeight + Number(atr) * atrWeight) / 100,
        result: Number(outcome.return_24h_pct),
      });
    }
    const points = [...pools.values()].map((items) => ({
      x: items.reduce((sum, item) => sum + item.score, 0) / items.length,
      y: items.reduce((sum, item) => sum + item.result, 0) / items.length,
    }));
    return { weights: `${donchianWeight}/${atrWeight}`, correlation: pearson(points), n: points.length };
  });
}

export function summarizeDecisions(events) {
  const decisions = events.filter((event) => event.decision !== "outcome");
  const eligible = decisions.filter(isEligibleDecision);
  const categories = {
    flag_model: eligible.filter((event) => decisionCategory(event) === "flag_model"),
    skip: eligible.filter((event) => event.decision === "skip"),
    watch: eligible.filter((event) => event.decision === "watch"),
    baseline: eligible,
  };
  const validatedRows = decisions.filter((event) => outcomeData(event)?.status === "validated").length;
  const unresolvedRows = decisions.filter((event) => outcomeData(event)?.status === "unresolved").length;
  return {
    totalRows: decisions.length,
    uniquePools: new Set(decisions.map((event) => event.pool_address).filter(Boolean)).size,
    validatedRows,
    unresolvedRows,
    pendingRows: decisions.length - validatedRows - unresolvedRows,
    ruleFlags: decisions.filter((event) => decisionCategory(event) === "flag_rule").length,
    modelFlags: decisions.filter((event) => decisionCategory(event) === "flag_model").length,
    eligiblePools: new Set(eligible.map((event) => event.pool_address).filter(Boolean)).size,
    categories: Object.fromEntries(Object.entries(categories).map(([key, rows]) => [key, groupMetrics(rows)])),
    weights: weightEvaluations(eligible),
  };
}
