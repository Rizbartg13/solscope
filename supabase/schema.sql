create extension if not exists pgcrypto;

create table if not exists public.decisions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  pool_address text not null,
  pool_name text not null,
  dex_name text not null,
  decision text not null check (decision in ('watch', 'skip', 'flag', 'outcome')),
  reason text not null,
  metrics jsonb not null default '{}'::jsonb,
  outcome text check (outcome in ('active', 'dead', 'rug', 'recovered')),
  outcome_note text
);

create index if not exists decisions_created_at_idx on public.decisions (created_at desc);
create index if not exists decisions_pool_address_idx on public.decisions (pool_address, created_at desc);

alter table public.decisions enable row level security;

-- Reads and writes go through the Next.js server using the service-role key.
-- No public table policy is granted; the key is never sent to the browser.
-- The service-role key needs explicit table privileges: without this GRANT,
-- inserts fail with 42501 "permission denied for table decisions".
grant select, insert, update, delete on public.decisions to service_role;
