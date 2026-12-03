import { NextResponse } from "next/server";
import { fetchSolanaPools } from "../../../lib/coingecko.js";
import { analyzePool } from "../../../lib/risk.js";
import { recordScreening } from "../../../lib/records.js";
import { hasDecisionStore } from "../../../lib/supabase.js";
import { settleDueOutcomes } from "../../../lib/audit.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized scheduled job." }, { status: 401 });
  }
  if (!hasDecisionStore()) {
    return NextResponse.json({ error: "Decision store is not configured." }, { status: 503 });
  }

  try {
    const audit = await settleDueOutcomes();
    const { pools: marketPools, targetDexCount, candidateCount, universeSource, universeNote } = await fetchSolanaPools({ origin: "scheduled" });
    const pools = marketPools.map((pool) => analyzePool(pool, { equityUsd: 10000, riskPercent: 1 }));
    const decisions = await recordScreening(pools, "scheduled");
    return NextResponse.json({
      ok: true,
      origin: "scheduled",
      screenedAt: decisions[0]?.created_at || new Date().toISOString(),
      screened: decisions.length,
      uniqueCandidates: candidateCount,
      targetDexCount,
      universeSource,
      universeNote,
      audit,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Scheduled screening failed." }, { status: error.status || 500 });
  }
}
