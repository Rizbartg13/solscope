import { NextResponse } from "next/server";
import { readAllDecisionEvents } from "../../lib/supabase.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const decisions = await readAllDecisionEvents();
    const body = decisions.map((event) => JSON.stringify(event)).join("\n");
    return new NextResponse(body ? `${body}\n` : "", {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Content-Disposition": "attachment; filename=decisions.jsonl",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Could not export the decision log." }, { status: error.status || 502 });
  }
}
