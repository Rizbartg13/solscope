# SolScope — Brief 029 delivery

## Project

- Public repository: https://github.com/Rizbartg13/solscope
- Existing live Vercel project: https://solscope-puce.vercel.app
- Scope: revise the existing app, keep the repository public, keep the same Vercel project, and preserve historical decision rows and scores.

## Delivered in source

- 24-hour outcome audit from actual CoinGecko hourly OHLCV and reserve snapshots, with structured validated/unresolved outcomes and conditional idempotent updates.
- Decision and validation summaries using unique pool n, eligible-universe baseline, explicit rule/model flag categories, and the frozen 65/35 Score v1 with descriptive 50/50 and 80/20 comparisons.
- Vercel Hobby-compatible daily cron configuration, rotating CoinGecko megafilter candidate discovery, scheduled origin labels, remaining-run display, and stale-data 429 fallback.
- Read-only Jupiter route quotes alongside the rough SolScope estimate; no transaction submission, staged selling or stress replay.
- Updated README, v4 demo script, schema migration and limitations/prize wording.

## Deployment requirements

- Apply the updated `supabase/schema.sql` in the existing Supabase project before the new app version reads the added `origin` column and JSONB outcomes.
- Set `CRON_SECRET` in the existing Vercel project's server environment settings so the daily `/api/cron` route can run. Existing CoinGecko and Supabase secrets remain in Vercel and are not committed.
- The existing GitHub-to-Vercel integration deploys changes from `main`; no repository or Vercel project was created for this revision.

## Evidence limits

The prior operational audit found approximately 26 unique pools among hundreds of repeated decision rows, one WATCH pool, and no outcomes. Historical scores are not changed. Backfilled rows whose 24-hour liquidity snapshots are unavailable remain unresolved; the validation panel must be read with its unique-pool n and is not proof of predictive skill or calibration.
