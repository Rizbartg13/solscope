const BASE_URL = "https://pro-api.coingecko.com/api/v3";
const TARGET_DEX = /raydium|orca|meteora/i;
const PAGE_CANDIDATES = 5;
const SCREEN_POOL_LIMIT = 30;
const DAILY_SORTS = ["h24_volume_usd_desc", "h1_trending", "h24_trending", "h24_tx_count_desc", "pool_created_at_desc"];

function numberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function includedAttributes(included, type, id) {
  return included?.find((item) => item.type === type && item.id === id)?.attributes ?? {};
}

function poolFromJsonApi(item, included) {
  const attributes = item.attributes ?? {};
  const baseId = item.relationships?.base_token?.data?.id;
  const quoteId = item.relationships?.quote_token?.data?.id;
  const dexId = item.relationships?.dex?.data?.id;
  const base = includedAttributes(included, "token", baseId);
  const quote = includedAttributes(included, "token", quoteId);
  const dex = includedAttributes(included, "dex", dexId);
  const address = attributes.address || String(item.id || "").replace(/^solana_/, "");
  const feePercent = numberOrNull(attributes.pool_fee_percentage);

  return {
    address,
    name: attributes.name || `${base.symbol || "?"} / ${quote.symbol || "?"}`,
    dexName: dex.name || dexId || "Unknown DEX",
    baseSymbol: base.symbol || "—",
    quoteSymbol: quote.symbol || "—",
    baseTokenAddress: base.address || String(baseId || "").replace(/^solana_/, "") || null,
    baseTokenDecimals: numberOrNull(base.decimals),
    quoteTokenAddress: quote.address || String(quoteId || "").replace(/^solana_/, "") || null,
    priceUsd: numberOrNull(attributes.base_token_price_usd),
    liquidityUsd: numberOrNull(attributes.reserve_in_usd),
    volume24hUsd: numberOrNull(attributes.volume_usd?.h24),
    change24hPct: numberOrNull(attributes.price_change_percentage?.h24),
    createdAt: attributes.pool_created_at || null,
    feeBps: feePercent === null ? null : feePercent * 100,
    feeSource: feePercent === null ? null : "CoinGecko pool_fee_percentage",
  };
}

async function cgRequest(path, params = {}) {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    const error = new Error("CoinGecko API key is missing. Add COINGECKO_API_KEY in the server environment.");
    error.status = 503;
    throw error;
  }

  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }

  let response;
  try {
    response = await fetch(url, {
      headers: { "x-cg-pro-api-key": apiKey, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    const error = new Error("CoinGecko could not be reached. Try again shortly.");
    error.status = 502;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(`CoinGecko returned HTTP ${response.status}. Check API access and rate limits.`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

async function fetchPoolPage(page) {
  return cgRequest("/onchain/networks/solana/pools", {
    include: "base_token,quote_token,dex",
    sort: "h24_volume_usd_desc",
    page,
  });
}

async function fetchMegafilterPage(page, sort) {
  return cgRequest("/onchain/pools/megafilter", {
    networks: "solana",
    include: "base_token,quote_token,dex",
    sort,
    reserve_in_usd_min: 100000,
    h24_volume_usd_min: 5000,
    page,
  });
}

export async function fetchSolanaPools({ origin = "manual" } = {}) {
  const rotation = origin === "scheduled" ? new Date().getUTCDay() % DAILY_SORTS.length : 0;
  const sort = DAILY_SORTS[rotation];
  const seen = new Map();
  const target = new Map();
  let universeSource = "CoinGecko Onchain megafilter";
  let universeNote = null;

  try {
    for (let page = 1; page <= PAGE_CANDIDATES && target.size < SCREEN_POOL_LIMIT; page += 1) {
      const response = await fetchMegafilterPage(page, sort);
      collectPools(response, seen, target);
    }
  } catch {
    seen.clear();
    target.clear();
    universeSource = "CoinGecko Solana pools feed (megafilter fallback)";
    universeNote = "CoinGecko Onchain megafilter was unavailable; the screen used the standard Solana pool feed instead.";
    for (let page = 1; page <= PAGE_CANDIDATES && target.size < SCREEN_POOL_LIMIT; page += 1) {
      const response = await fetchPoolPage(page);
      collectPools(response, seen, target);
    }
  }

  const targetPools = [...target.values()].sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0));
  const allPools = [...seen.values()].sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0));
  const selected = targetPools.length >= SCREEN_POOL_LIMIT
    ? targetPools.slice(0, SCREEN_POOL_LIMIT)
    : [...targetPools, ...allPools.filter((pool) => !target.has(pool.address)).slice(0, SCREEN_POOL_LIMIT - targetPools.length)];

  const candles = await mapWithConcurrency(selected, 4, async (pool) => {
    try {
      return await fetchHourlyCandles(pool.address);
    } catch {
      return [];
    }
  });

  return {
    pools: selected.map((pool, index) => ({ ...pool, candles: candles[index] })),
    targetDexCount: targetPools.length,
    universeSource,
    universeNote,
    candidateCount: seen.size,
  };
}

function collectPools(response, seen, target) {
  for (const item of response.data || []) {
    const pool = poolFromJsonApi(item, response.included || []);
    if (!pool.address || seen.has(pool.address)) continue;
    seen.set(pool.address, pool);
    if (TARGET_DEX.test(pool.dexName)) target.set(pool.address, pool);
  }
}

export async function fetchHourlyCandles(address) {
  return readHourlyCandles(address, { aggregate: 1, limit: 30, currency: "usd", token: "base", include_empty_intervals: true });
}

export async function fetchHourlyCandlesRange(address, startSeconds, endSeconds) {
  const results = new Map();
  let beforeTimestamp = Math.floor(endSeconds / 3600) * 3600 + 3599;
  const earliestNeeded = Math.floor(startSeconds / 3600) * 3600 - 3600;

  for (let page = 0; page < 10; page += 1) {
    const rows = await readHourlyCandles(address, {
      aggregate: 1,
      limit: 1000,
      before_timestamp: beforeTimestamp,
      currency: "usd",
      token: "base",
      include_empty_intervals: true,
    });
    if (!rows.length) break;
    for (const candle of rows) results.set(candle.timestamp, candle);
    const oldest = rows[0].timestamp;
    if (oldest <= earliestNeeded || rows.length < 1000) break;
    beforeTimestamp = oldest - 1;
  }
  return [...results.values()].sort((a, b) => a.timestamp - b.timestamp);
}

async function readHourlyCandles(address, params) {
  const response = await cgRequest(
    `/onchain/networks/solana/pools/${encodeURIComponent(address)}/ohlcv/hour`,
    params,
  );
  const rows = response.data?.attributes?.ohlcv_list || [];
  return rows
    .filter((row) => Array.isArray(row) && row.length >= 6 && row.slice(0, 6).every((value) => Number.isFinite(Number(value))))
    .map((row) => ({ timestamp: Number(row[0]), open: Number(row[1]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]) }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

export async function fetchPoolLiquidity(address) {
  const response = await cgRequest(`/onchain/networks/solana/pools/${encodeURIComponent(address)}`);
  const reserve = numberOrNull(response.data?.attributes?.reserve_in_usd);
  if (reserve === null) {
    const error = new Error("CoinGecko did not return a liquidity snapshot for this pool.");
    error.status = 404;
    throw error;
  }
  return reserve;
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}
