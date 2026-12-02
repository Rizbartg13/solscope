const BASE_URL = "https://pro-api.coingecko.com/api/v3";
const TARGET_DEX = /raydium|orca|meteora/i;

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
    error.status = response.status === 429 ? 429 : 502;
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

export async function fetchSolanaPools() {
  const seen = new Map();
  const target = new Map();
  for (let page = 1; page <= 5 && target.size < 20; page += 1) {
    const response = await fetchPoolPage(page);
    for (const item of response.data || []) {
      const pool = poolFromJsonApi(item, response.included || []);
      if (!pool.address || seen.has(pool.address)) continue;
      seen.set(pool.address, pool);
      if (TARGET_DEX.test(pool.dexName)) target.set(pool.address, pool);
    }
  }

  const targetPools = [...target.values()].sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0));
  const allPools = [...seen.values()].sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0));
  const selected = targetPools.length >= 20
    ? targetPools.slice(0, 20)
    : [...targetPools, ...allPools.filter((pool) => !target.has(pool.address)).slice(0, 20 - targetPools.length)];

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
  };
}

async function fetchHourlyCandles(address) {
  const response = await cgRequest(
    `/onchain/networks/solana/pools/${encodeURIComponent(address)}/ohlcv/hour`,
    { aggregate: 1, limit: 30, currency: "usd", token: "base", include_empty_intervals: true },
  );
  const rows = response.data?.attributes?.ohlcv_list || [];
  return rows
    .filter((row) => Array.isArray(row) && row.length >= 6 && row.slice(0, 6).every((value) => Number.isFinite(Number(value))))
    .map((row) => ({ timestamp: Number(row[0]), open: Number(row[1]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]) }))
    .sort((a, b) => a.timestamp - b.timestamp);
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
