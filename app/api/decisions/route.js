import { NextResponse } from "next/server";
import { hasDecisionStore, readAllDecisionEvents } from "../../../lib/supabase.js";
import { summarizeDecisions } from "../../../lib/validation.js";
import { recordOutcome } from "../../../lib/records.js";
import { enforceRateLimit } from "../../../lib/rate-limit.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!hasDecisionStore()) return NextResponse.json({ configured: false, decisions: [], summary: summarizeDecisions([]) });
  try {
    const all = await readAllDecisionEvents();
    return NextResponse.json({
      configured: true,
      decisions: all.slice(0, 500),
      summary: summarizeDecisions(all),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Could not load the decision log." }, { status: error.status || 502 });
  }
}

export async function POST(request) {
  const rate = enforceRateLimit(request, "outcome", 20, 60 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Outcome write rate limit reached. Try again later." }, { status: 429, headers: { "Retry-After": String(rate.retryAfter) } });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const poolAddress = String(body?.pool_address || "").trim();
  const outcome = String(body?.outcome || "");
  const allowed = new Set(["active", "dead", "rug", "recovered"]);
  if (!poolAddress || poolAddress.length > 100 || !allowed.has(outcome)) {
    return NextResponse.json({ error: "Provide a pool address and a valid outcome (active, dead, rug, or recovered)." }, { status: 400 });
  }

  try {
    const event = await recordOutcome({
      poolAddress,
      poolName: String(body?.pool_name || "Unknown pool").slice(0, 150),
      dexName: String(body?.dex_name || "Unknown DEX").slice(0, 100),
      outcome,
      note: body?.note,
      sourceDecisionId: body?.source_decision_id,
    });
    return NextResponse.json({ event }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Could not record the outcome." }, { status: error.status || 502 });
  }
}
