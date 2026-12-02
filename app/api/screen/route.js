import { NextResponse } from "next/server";
import { fetchSolanaPools } from "../../../lib/coingecko.js";
import { analyzePool } from "../../../lib/risk.js";
import { recordScreening } from "../../../lib/records.js";
import { hasDecisionStore, readDecisionEvents } from "../../../lib/supabase.js";
import { enforceRateLimit } from "../../../lib/rate-limit.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  const rate = enforceRateLimit(request, "screen", 3, 10 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Screening rate limit reached. Try again later." }, { status: 429, headers: { "Retry-After": String(rate.retryAfter) } });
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
    const { pools: marketPools, targetDexCount } = await fetchSolanaPools();
    const settings = {
      equityUsd: body?.equityUsd,
      riskPercent: body?.riskPercent,
    };
    const pools = marketPools.map((pool) => analyzePool(pool, settings));
    await recordScreening(pools);
    return NextResponse.json({
      pools,
      screenedAt: new Date().toISOString(),
      count: pools.length,
      targetDexCount,
      note: targetDexCount < 20 ? `CoinGecko returned ${targetDexCount} Raydium/Orca/Meteora pools in the scanned pages; other Solana pools fill the remaining rows and are labeled by DEX.` : null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 500;
    return NextResponse.json({ error: error.message || "Screening failed." }, { status });
  }
}
