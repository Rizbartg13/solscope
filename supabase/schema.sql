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
  outcome jsonb,
  outcome_note text,
  origin text not null default 'manual' check (origin in ('manual', 'scheduled', 'demo'))
);

-- Existing installations keep their historic decisions and scores. Convert old
-- text outcome labels to small JSON objects so new audit measurements are typed.
alter table public.decisions drop constraint if exists decisions_outcome_check;
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'decisions'
      and column_name = 'outcome' and data_type = 'text'
  ) then
    alter table public.decisions alter column outcome type jsonb using
      case when outcome is null then null
        when left(ltrim(outcome), 1) = '{' then outcome::jsonb
        else jsonb_build_object('status', 'manual', 'type', outcome)
      end;
  end if;
end $$;

alter table public.decisions add column if not exists origin text not null default 'manual';
update public.decisions set origin = 'manual' where origin is null;
alter table public.decisions drop constraint if exists decisions_origin_check;
alter table public.decisions add constraint decisions_origin_check check (origin in ('manual', 'scheduled', 'demo'));

create index if not exists decisions_created_at_idx on public.decisions (created_at desc);
create index if not exists decisions_pool_address_idx on public.decisions (pool_address, created_at desc);
create index if not exists decisions_outcome_pending_idx on public.decisions (created_at) where outcome is null;

alter table public.decisions enable row level security;

-- Reads and writes go through the Next.js server using the service-role key.
-- No public table policy is granted; the key is never sent to the browser.
grant select, insert, update, delete on public.decisions to service_role;
