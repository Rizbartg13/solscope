import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const baseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!baseUrl || !serviceKey) {
  throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local before exporting.");
}

const allRows = [];
for (let offset = 0; offset < 50000; offset += 1000) {
  const url = new URL(`${baseUrl}/rest/v1/decisions`);
  url.search = new URLSearchParams({
    select: "id,created_at,pool_address,pool_name,dex_name,decision,reason,metrics,outcome,outcome_note",
    order: "created_at.asc,id.asc",
    limit: "1000",
    offset: String(offset),
  }).toString();
  const response = await fetch(url, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  if (!response.ok) throw new Error(`Supabase export failed with HTTP ${response.status}.`);
  const page = await response.json();
  allRows.push(...page);
  if (page.length < 1000) break;
}

const contents = allRows.map((row) => JSON.stringify(row)).join("\n");
const output = fileURLToPath(new URL("../decisions.jsonl", import.meta.url));
await writeFile(output, contents ? `${contents}\n` : "", "utf8");
console.log(`Wrote ${allRows.length} events to decisions.jsonl`);
