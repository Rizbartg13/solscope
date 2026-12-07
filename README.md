# SolScope

SolScope audits its own Solana onchain risk screens 24 hours later using real CoinGecko hourly candles and reserve snapshots. Each mature decision is marked validated only when the observed return, worst hourly drawdown, and aligned liquidity change are all available; otherwise it stays explicitly unresolved. The validation panel compares risk categories with the eligible-pool baseline, using one median per unique pool—not repeated decision rows.

> **Live app:** https://solscope-puce.vercel.app · **Public repository:** https://github.com/Rizbartg13/solscope

**Built 1–15 Dec 2026 for the Long Tail hackathon.**

## What it does

- Solana pool screening from CoinGecko Onchain pool prices, reserve liquidity, 24-hour volume, and hourly OHLCV.
- Frozen **Score v1**: 65% Donchian position + 35% ATR risk score. The weights are not calibrated or proven predictive.
- ATR-based risk illustration with a 2×ATR stop and position notional capped at entered account equity.
- Separate `FLAG · RULE` exclusions (liquidity below $250,000 or insufficient candle history) from `FLAG · MODEL` Donchian/ATR risk signals; `SKIP` and `WATCH` remain distinct.
- Append-only decision history with `manual`, `scheduled`, or `demo` origin, original inputs, and scores.
- Automated 24-hour outcomes from real CoinGecko hourly OHLCV and reserve snapshots; missing/delisted history stays `unresolved` rather than estimated.
- A validation panel with per-pool medians, unique-pool n, an eligible-universe baseline, and descriptive 50/50, 65/35, and 80/20 score-weight comparisons.
- Read-only Jupiter quote preview for $100/$250/$500 spot-notional sell quotes alongside SolScope's rough reserve-model illustration; no swap is built or sent.
- Phantom/Solflare public-address connection and a local wallet-specific watchlist; no signature or transaction is requested.

## Decision and outcome audit

Every successful manual or scheduled screen appends one decision row per pool to `public.decisions`. Rows preserve their original decision, reason, score, and input metrics. Outcomes are added only after the observation window and never overwrite the decision or score. Conditional `outcome IS NULL` updates make automated settlement idempotent; manual evidence is a separate appended event. Legacy rows are labeled `manual`, not organic.

The 24-hour audit uses the nearest completed hourly close at or before each endpoint. Return is close-to-close, maximum drawdown is the worst hourly low relative to the starting close, and liquidity change compares the recorded starting `reserve_in_usd` with a CoinGecko reserve snapshot aligned within 90 minutes of the 24-hour endpoint. These are hourly-resolution observations, not tick-exact measurements. If a complete price window or aligned reserve snapshot is unavailable, the row remains unresolved and the note identifies missing evidence; no price or liquidity is estimated.

**Live audit snapshot — 7 Dec 2026, 07:46 as displayed by the app:** 530 decision rows across **124 unique pools**; 43 validated, 367 unresolved, and 120 still pending their 24-hour window. The application reports the full decision history in the audit strip. The validation panel is narrower: it includes the eligible universe only (reported liquidity ≥$250,000, ≥21 hourly candles, and positive price), and excludes rule/exclusion flags and incomplete outcomes.

Current panel values at that snapshot (medians are per unique pool; n counts pools with complete values for that metric):

| Category | Pools in category / complete | Median 24h return | Median max drawdown | Median liquidity change (USD) | Median liquidity change (%) |
|---|---:|---:|---:|---:|---:|
| FLAG · MODEL | 3 / 1 | +10.84% (n=1) | -0.84% (n=1) | -$68,493.71 (n=1) | -16.02% (n=1) |
| SKIP | 46 / 5 | -2.42% (n=5) | -11.63% (n=5) | -$59,845.25 (n=5) | -2.40% (n=5) |
| WATCH | 3 / 0 | n/a (n=0) | n/a (n=0) | n/a (n=0) | n/a (n=0) |
| Eligible baseline | 48 / 6 | -2.42% (n=6) | -11.60% (n=6) | -$64,169.48 (n=6) | -3.19% (n=6) |

The final two columns are the median absolute liquidity change (USD) and median relative liquidity change (%), respectively. Category pool counts overlap because the same pool can appear under different decisions on repeated screens; they are not intended to sum to the baseline count. The latest panel's validated sample is **n=6**, so these figures are an initial descriptive evaluation, not evidence of predictive skill. Median of all 43 validated rows is −2.42% (same as the per-pool median over 6 eligible pools), computed with lib/validation.js from decisions.jsonl.

Stored-component score/return correlations at the same snapshot were 50/50: r=0.90 (n=6 pools), frozen 65/35: r=0.90 (n=6), and 80/20: r=0.91 (n=6). The score remains Score v1 at 65/35; these tiny, selected samples are not calibration and cannot establish that one weighting predicts outcomes.

The raw log contains dust-pool artifacts—for example, a BUFFETT/SOL row with a reported +137.275% move and starting liquidity around $0.000007. Such records remain in the append-only audit trail but are excluded from validation medians by the $250,000 liquidity eligibility floor (and candle/price requirements).

The public JSONL export is available at `/decisions.jsonl`; `npm run export:decisions` refreshes the local snapshot. The decision-log UI shows up to 500 newest rows, while audit counts and panel summaries use the full stored history.

## Market universe and scheduled runs

Manual screens use the CoinGecko Onchain pool feed. Daily scheduled screens use its Solana megafilter endpoint with minimum reserve/volume filters, five result pages, and rotating sort modes (volume, trending, transaction count, newest pools). Up to 30 pools are analyzed per run, preferring Raydium/Orca/Meteora and using other Solana pools only as labeled fill. Discovery expands the candidate universe; it cannot guarantee new unique pools every day.

Vercel Hobby supports daily cron frequency, so `vercel.json` schedules one run at 00:05 UTC. The job first settles matured outcomes, then writes a new `scheduled` screen. Set `CRON_SECRET` in the existing Vercel project environment; the cron route requires its bearer secret. CoinGecko and Supabase credentials stay server-side in Vercel. Apply the current `supabase/schema.sql` to the existing Supabase project.

The `/api/screen` limit remains **3 POST requests per 10 minutes**. The UI shows the remaining allowance. A 429 serves the last logged screening with its original time, an explicit not-fresh label, and a retry countdown. The displayed allowance is best-effort per server instance; the response's `Retry-After` remains authoritative.

## How Coingecko API is used

SolScope requests CoinGecko's Onchain API server-side, using the existing `COINGECKO_API_KEY` environment variable; the key is never sent to the browser.

- The Solana pool feed supplies manually screened candidate pool/token/DEX records, price, `reserve_in_usd`, volume, and 24-hour change.
- The Solana megafilter supplies the rotating daily scheduled candidate universe.
- Hourly pool OHLCV supplies Donchian/ATR inputs and the later 24-hour return/drawdown observations.
- A pool reserve snapshot at the 24-hour endpoint supplies the liquidity-change measure. A missing history or suitably aligned reserve remains unresolved.

The resulting figures are provider-reported data. The app keeps raw decision inputs and outcome provenance visible and does not treat unavailable data as zero.

## How Solana is used

All market and candle evidence is for CoinGecko Onchain's `solana` network, and the app screens Solana pool addresses. Phantom/Solflare is optional and exposes only the user's public address to keep a local watchlist; there are no wallet signatures, token approvals, swaps, or submitted transactions. SolScope uses Solana onchain data through CoinGecko Onchain, which is the project's stated Solana onchain-data eligibility basis for the hackathon.

## How SolScope differs from the Builder Kit 'Screener with a decision log' recipe

1. **24-hour outcome audit:** real hourly OHLCV and reserve snapshots are attached to old decisions; missing data stays unresolved. The recipe does not settle each decision against later market observations.
2. **Pool-level validation:** medians collapse repeated rows to one value per pool and show category n plus the same eligible-universe baseline. The rule/exclusion FLAG is not presented as a model prediction.
3. **Read-only Jupiter comparison:** route quotes are shown beside a rough reserve estimate; no swap is built, signed, or submitted.
4. **Bespoke risk and audit implementation:** CoinGecko intake, Donchian/ATR scoring, audit settlement, append-only records, and rate limiting are implemented in the app's own modules rather than a starter/recipe kit.

## Honest execution-cost comparison

The existing 50/50 constant-product reserve calculation is a **rough estimate / rough illustration** only. It does not fit Orca Whirlpool or Meteora DLMM concentrated/discrete liquidity, is not a primary decision input, and is not used for position sizing. Jupiter shows a read-only live route quote beside the estimate. Quote-vs-spot is not realized slippage and is not calibration against executions. There is no swap execution, staged selling, or stress replay.

One observed example from the existing live comparison: for Raydium CLMM SOL/USDC pool `3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv`, CoinGecko reported SOL at $63.9344507 and reserve liquidity $5,101,271.58. A Jupiter quote for 1.403 SOL returned 89.428146 USDC; its roughly $89.70 spot notional makes output about 0.30% below notional, while the constant-product estimate was about 0.0035% impact. This is a single quote comparison, not realized execution evidence.

## Setup and environment

Requirements: Node.js 22+, CoinGecko Onchain/megafilter access, and a Supabase project.

1. Install dependencies and copy `.env.example` to `.env.local`.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the existing Supabase project.
3. Configure `COINGECKO_API_KEY`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` as server-only environment variables. Never use `NEXT_PUBLIC_` for the service-role key or commit any secret.
4. For the scheduled route, set a private `CRON_SECRET` locally; in production set it only in the existing Vercel project's environment settings and redeploy.
5. Run `npm run dev`; a successful manual screen persists decisions before showing them. `npm run export:decisions` creates a local JSONL snapshot.

## Awards and build window

The listed Long Tail hackathon prizes are total prize values, not cash totals:

- 1st: $3,000 USDC + a one-year CoinGecko API Lite plan worth $5,988 (total value $8,988).
- 2nd: $2,000 USDC + the same one-year Lite plan worth $5,988 (total value $7,988).
- 3rd: $1,250 USDC + the same one-year Lite plan worth $5,988 (total value $7,238).
- 4th and 5th: CoinGecko Analyst plan worth $1,548 each; no USDC.

Built 1–15 Dec 2026 for the Long Tail hackathon.

## Images and demo

The checked-in screenshots are real captures from 6 Dec 2026 of the current deployment, showing the live audit strip (410 rows, 101 unique pools, 43 validated, 307 unresolved) and the validation panel. Consult the live app for the current panel.

![SolScope pool watchboard](docs/screenshots/pool-watchboard.png)

![SolScope append-only decision log](docs/screenshots/decision-log.png)

See [`DEMO-SCRIPT.md`](DEMO-SCRIPT.md) for the recording script. Do not narrate unavailable outcomes as validated; show each n and unresolved status.

Demo video: `solscope-demo-16x9-v6.mp4` (2:45, 1280x720, H.264 + AAC) — a true-30fps screen recording of the live app (OBS Studio), narration verbatim from [`DEMO-SCRIPT.md`](DEMO-SCRIPT.md), subtitles split to 46 cues in a dedicated letterbox strip (font 17), ZERO effects: no drift, zoom, push-in, pan, stagger or fade — the only motion is the real cursor and real page changes; it opens on the full watchboard home (audit strip 530/124/43/367, snapshot 7 Dec 2026), then the SOL/USDC SKIP row (−2.42% 24h return), the append-only decision log, and the validation panel; the end card is one static frame with the repo + live links + CoinGecko attribution. v6 re-records the takes (7 Dec 2026) after the first OBS session captured the OBS window in the opening seconds of every take; the recording pipeline now verifies the OBS window is hidden before each take. One live screen was run during the S2 take (recorded 6 Dec 2026, log 440 → 470 during that take); no other screen was run for the recording. The S3 narration states the 7 Dec snapshot (530 rows, 124 pools, 367 unresolved); the live log grows daily by scheduled screens — consult the live app for current counts. Re-validation: script gates pass (dupcheck 0.8% mid-video, longest freeze 0.07s, 46 subtitle cues 1-line, end-card static); operator spot-checked key frames including the S1 strip and the S3 narration/visual match.

## Attribution and limitations

**Powered by CoinGecko API** — pool, megafilter, reserve, and OHLCV data are fetched server-side. Jupiter is used only for read-only route quotes.

SolScope is a screening and audit tool, not investment advice or an execution venue. Hourly candles provide approximate 24-hour observations, not tick-exact boundaries. CoinGecko history and historical reserve snapshots can be unavailable; outcomes then remain unresolved. Current validated panel sample n=6 and small category samples are descriptive only. The raw audit log can contain dust-pool artifacts (for example, BUFFETT/SOL with a reported +137.275% move and starting liquidity around $0.000007); these remain in the append-only history but are excluded from panel medians by the $250,000 liquidity floor and other eligibility requirements. Score v1 is frozen but uncalibrated and unproven. Fees can use a disclosed 30 bps fallback; slippage is an unsuitable rough reserve model for CLMM/DLMM and not a sizing input. Manual `dead`/`rug` evidence is user-recorded, not an automated diagnosis.