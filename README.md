# SolScope

Solana DEX risk screener and append-only decision history for the Long Tail Hackathon, Trading & Financial Markets track. SolScope screens Raydium, Orca and Meteora pools using CoinGecko Onchain data; it does not promise or claim trading profits.

> **Live app:** https://solscope-puce.vercel.app. The existing public repository and Vercel project remain the deployment source; this work revises that app rather than creating a replacement.

**Built 1–15 Dec 2026 for the Long Tail hackathon.**

## Features

- CoinGecko Solana pool prices, reserve liquidity, 24-hour volume and hourly OHLCV.
- Frozen **Score v1**: `65% × Donchian position + 35% × ATR risk score`; 20-hour Donchian channel and 14-period simple-average true range (ATR). The weights are not calibrated or proven predictive.
- ATR-based risk illustration using a 2×ATR stop; position notional is capped at entered account equity.
- Clear separation between `FLAG · RULE` exclusions (liquidity below $250,000 or insufficient candle history) and `FLAG · MODEL` signals (Donchian/ATR risk conditions). `SKIP` and `WATCH` are separate categories.
- Append-only screening history with origin (`manual`, `scheduled`, or `demo`), original inputs and score. The one-time schema migration labels legacy rows `manual`; they are not described as organic.
- Automated 24-hour audit fields on original screening rows, derived from real CoinGecko hourly OHLCV and reserve snapshots. Missing data, delisted pools or unavailable historic liquidity are explicitly `unresolved`; no outcomes are synthesized.
- Validation panel comparing only eligible `FLAG · MODEL`, `SKIP`, and `WATCH` rows against the same eligible-pool baseline. Medians collapse repeated rows to one value per pool and show unique-pool n.
- Initial score-weight comparison for 50/50, frozen 65/35, and 80/20 using stored Donchian/ATR components and validated outcomes. This is descriptive initial evaluation, not predictive proof or calibration.
- Read-only Jupiter quote preview for one selected pool at $100, $250 and $500 spot-notional sizes, alongside SolScope's rough reserve-model illustration. It does not build or submit swaps.
- Phantom/Solflare public-address connection and a local, wallet-specific watchlist. No wallet signature or transaction is requested.

## Decision and outcome audit

Every successful manual or scheduled screen appends one decision row per pool to `public.decisions`. Each row keeps its original decision, reason, score and input metrics. The schema migration adds an origin and converts the prior text outcome field to JSONB without rewriting old scores. Automated outcomes fill only the initially empty outcome fields; retries use a conditional update (`outcome IS NULL`) so a row cannot be processed twice. Manual evidence remains a separate appended event.

Once a decision is at least 24 hours old, the scheduled audit reads CoinGecko hourly OHLCV for its historical window. Return is the close-to-close change between the nearest completed hourly observations; max drawdown is the worst hourly low relative to the starting close. The liquidity delta compares the recorded starting `reserve_in_usd` with a CoinGecko endpoint snapshot aligned within 90 minutes of the 24-hour endpoint. That hourly-resolution/timing rule is stored with the structured outcome. If either price coverage or the aligned liquidity snapshot is unavailable, the row is `unresolved`, includes any actually observed partial measures, and explains what is missing. Missing values are never estimated.

The validation panel includes only fully validated rows from the eligible universe: liquidity at least $250,000, at least 21 hourly candles, and a positive recorded price. It reports median return, drawdown and liquidity change for model flags, skips and watches, plus the eligible-universe baseline. Repeated screenings of one pool are first reduced to a per-pool median; n is unique pools, not rows. Rule/exclusion flags and incomplete outcomes do not enter the comparison. For n below five, every median remains paired with its n. Current samples are small (the prior audit found only about 26 unique pools and a single WATCH pool), so the panel is explicitly an initial evaluation, not calibration, a claim of predictive skill, or proof that a flag works.

The public JSONL export is available at `/decisions.jsonl`; `npm run export:decisions` refreshes the local snapshot. The application log shows up to 500 newest decision rows while its counts and validation summaries use the full stored history.

## Market universe and scheduled runs

Manual screens use the CoinGecko Onchain pool feed. Daily scheduled screens use the Onchain **megafilter** endpoint with Solana, minimum reserve/volume filters, five result pages and a rotating sort (volume, trending, transaction count, or newest pools). Up to 30 pools are analyzed per run, preferring Raydium/Orca/Meteora and using other Solana pools only as labeled fill. Rotating discovery expands the candidate universe; it does not guarantee a new pool on every day.

Vercel Hobby permits daily cron frequency, so `vercel.json` schedules one run at 00:05 UTC. The job first settles matured outcomes, then writes a new `scheduled` screen. Set `CRON_SECRET` as a server environment variable in the existing Vercel project's Settings → Environment Variables; the cron route rejects calls without its bearer secret. CoinGecko and Supabase credentials stay server-side in Vercel, never in the repository. Apply the updated `supabase/schema.sql` to the existing Supabase project before the deployment uses the new audit fields.

The `/api/screen` limit remains **3 POST requests per 10 minutes**. The UI shows the remaining allowance and the server's `Retry-After`; a 429 returns the last recorded screen from the log with its original timestamp and an explicit “last data / not fresh” label plus countdown. The existing in-memory limiter is best-effort across serverless instances, so its displayed count is not a globally coordinated quota.

## Honest execution-cost comparison

The existing 50/50 constant-product reserve calculation is a **rough estimate / ilustrasi kasar** only. It is not appropriate for Orca Whirlpool or Meteora DLMM concentrated/discrete liquidity, is not used to determine position sizing, and must not be treated as a primary decision input. The Jupiter preview is a read-only router quote versus CoinGecko spot notional; quote-vs-estimate is not a calibration against realized execution. There is no swap execution, staged selling, or stress replay.

Example observed during implementation: for the Raydium CLMM SOL/USDC pool `3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv`, CoinGecko reported SOL at $63.9344507 and reserve liquidity of $5,101,271.58. A live Jupiter quote for 1.403 SOL returned 89.428146 USDC. That input's CoinGecko spot notional is about $89.70, so the router output was about 0.30% below spot notional; SolScope's 50/50 formula at that notional estimates about 0.0035% impact (0.35 bps). This is one observed quote comparison only, not realized slippage evidence or a model validation.

## Setup and environment

Requirements: Node.js 22+, a CoinGecko API key with Solana Onchain/megafilter access, and a Supabase project.

1. Install dependencies and prepare local environment:

   ```sh
   npm install
   cp .env.example .env.local
   ```

2. In the existing Supabase project's SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). It is safe to rerun: it adds the new origin/outcome schema and preserves all old decisions and scores.
3. Set `COINGECKO_API_KEY`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` as server-side environment variables. The service-role key must never use a `NEXT_PUBLIC_` prefix or be committed.
4. For local scheduled-route calls, set a private `CRON_SECRET`. For production, set the same secret only in the existing Vercel project's environment settings and redeploy. Never put secret values in `.env.example`, source code, screenshots or git.
5. Run `npm run dev`. A successful manual screen writes the decision rows before showing results.
6. `npm run export:decisions` saves a local JSONL snapshot. The tracked snapshot is historical and is not the live database.

## Awards and build window

The listed Long Tail hackathon prizes are total prize values, not cash totals:

- 1st: $3,000 USDC + a one-year CoinGecko API Lite plan worth $5,988 (total prize value $8,988).
- 2nd: $2,000 USDC + the same one-year Lite plan worth $5,988 (total prize value $7,988).
- 3rd: $1,250 USDC + the same one-year Lite plan worth $5,988 (total prize value $7,238).
- 4th and 5th: CoinGecko Analyst plan worth $1,548 each; no USDC.

Built 1–15 Dec 2026 for the Long Tail hackathon.

## Images and demo

The screenshots below are historical interface captures from 3 Dec 2026, before the outcome audit panel and daily run changes; they are not evidence of current validated outcomes.

![SolScope pool watchboard](docs/screenshots/pool-watchboard.png)

![SolScope append-only decision log](docs/screenshots/decision-log.png)

See [`DEMO-SCRIPT.md`](DEMO-SCRIPT.md) for the v4 recording script. Do not narrate unavailable outcomes as validated; show the n and unresolved status on screen.

## Attribution and limitations

**Powered by CoinGecko API** — pool and OHLCV data are fetched server-side from CoinGecko Onchain. Jupiter is used only for read-only route quotes.

SolScope is a screening and audit tool, not investment advice or an execution venue. Hourly candles provide approximate 24-hour observations, not tick-exact boundary prices. CoinGecko history may be unavailable for older/delisted pools, and historical reserve snapshots may not exist; such outcomes remain unresolved. With only about 26 previously observed unique pools and very few WATCH pools, statistical power is weak. Score v1 is frozen but uncalibrated and unproven. Fees can use a disclosed 30 bps fallback; slippage is a rough constant-product illustration unsuitable for CLMM/DLMM and is not a sizing input. Manual `dead`/`rug` evidence is user-recorded, not an automated rug diagnosis.
