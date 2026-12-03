const TABLE = "decisions";

export function hasDecisionStore() {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

function getConfig() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    const error = new Error("Decision log is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    error.status = 503;
    throw error;
  }
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "https:" || !parsedUrl.hostname) throw new Error();
  } catch {
    const error = new Error("SUPABASE_URL must be a valid HTTPS URL. Check the Supabase Project URL in the server environment.");
    error.status = 503;
    throw error;
  }
  return { url, key };
}

async function request(path, options = {}) {
  const { url, key } = getConfig();
  let response;
  try {
    response = await fetch(`${url}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...options.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    const error = new Error("Could not reach the Supabase decision store.");
    error.status = 502;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(`Decision store returned HTTP ${response.status}. Check the Supabase URL, key, and schema.`);
    error.status = 502;
    throw error;
  }
  return response;
}

export async function appendDecisionEvents(events) {
  if (!Array.isArray(events) || events.length === 0) return [];
  const response = await request(`${TABLE}?select=*`, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(events),
  });
  return response.json();
}

export async function readDecisionEvents({ limit = 200, offset = 0 } = {}) {
  const params = new URLSearchParams({
    select: "id,created_at,pool_address,pool_name,dex_name,decision,reason,metrics,outcome,outcome_note,origin",
    order: "created_at.desc,id.desc",
    limit: String(Math.min(Math.max(Number(limit) || 200, 1), 1000)),
    offset: String(Math.max(Number(offset) || 0, 0)),
  });
  const response = await request(`${TABLE}?${params.toString()}`, { method: "GET" });
  return response.json();
}

export async function readAllDecisionEvents() {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 50000; offset += pageSize) {
    const page = await readDecisionEvents({ limit: pageSize, offset });
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}



export async function readPendingDecisionEvents(cutoff) {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 50000; offset += pageSize) {
    const params = new URLSearchParams({
      select: "id,created_at,pool_address,pool_name,dex_name,decision,reason,metrics,outcome,outcome_note,origin",
      decision: "in.(flag,skip,watch)",
      outcome: "is.null",
      created_at: `lte.${cutoff}`,
      order: "created_at.asc,id.asc",
      limit: String(pageSize),
      offset: String(offset),
    });
    const response = await request(`${TABLE}?${params.toString()}`, { method: "GET" });
    const page = await response.json();
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

export async function updateDecisionOutcome(id, outcome, note) {
  const query = new URLSearchParams({ id: `eq.${id}`, outcome: "is.null" });
  const response = await request(`${TABLE}?${query.toString()}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ outcome, outcome_note: note }),
  });
  return response.json();
}
