# SolScope

Solana DEX risk screener and append-only decision log for the Long Tail Hackathon, Trading & Financial Markets track. SolScope screens Raydium, Orca and Meteora pools using CoinGecko Onchain data; it does not promise or claim trading profits.

> **Status:** Source is implemented in this folder. A live public deployment still needs the user's CoinGecko key, a Supabase project, and Vercel deployment. The checked-in images below are illustrative UI previews, not captured browser screenshots; replace them with 2–4 real screenshots/GIFs before final submission.

## Features

- Solana pool price, liquidity, 24-hour volume and price change from CoinGecko Onchain API.
- Hourly OHLCV-based 20-bar Donchian channel, 14-period simple-average true range (ATR), and a transparent setup score: `65% × Donchian position + 35% × ATR risk score` where `ATR risk score = clamp(100 − 10 × ATR%, 0, 100)`.
- ATR risk sizing: user-defined equity and risk percentage, a 2×ATR stop, dollar risk and suggested position size capped at account equity (no leverage assumed).
- Per-pool fee estimate and reserve-based slippage estimate, with the fallback fee assumption clearly identified.
- Append-only decisions with timestamp, reason and metrics in Supabase; public `/decisions.jsonl` export and local snapshot file.
- Manual pool outcome events (`active`, `dead`, `rug`, `recovered`) so a pool's prior screening history is not removed. SolScope does not infer a rug solely from a pool disappearing from a ranked feed.
- Phantom and Solflare connect for a wallet-specific local watchlist. The app only reads the public wallet address; it does not request a signature or submit a transaction.

## Setup

Requirements: Node.js 22 or newer, a CoinGecko Pro API key with Onchain API access, and a free Supabase project.

1. Install dependencies and prepare local environment:

   ```sh
   npm install
   cp .env.example .env.local
   ```

2. Create a Supabase project. In its SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). Copy the Project URL and service-role key from the project's API settings into `.env.local` as `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The service-role key is server-only; never expose it as a `NEXT_PUBLIC_*` variable or commit it.
3. Put the CoinGecko key in `.env.local` as `COINGECKO_API_KEY`. Never put a real key in `.env.example`, source code, screenshots, or git.
4. Start the app:

   ```sh
   npm run dev
   ```

   Open `http://localhost:3000`. A successful screen fetch writes its decision events to Supabase before displaying the result. The market screen requires both the CoinGecko key and Supabase configuration.
5. To save a local JSONL snapshot of the full Supabase log, run `npm run export:decisions`. The public endpoint `/decisions.jsonl` streams the current database log as newline-delimited JSON; the tracked `decisions.jsonl` starts empty and can be refreshed with the export command.

## How CoinGecko API is used

All pool market figures and OHLCV are fetched server-side from `https://pro-api.coingecko.com/api/v3`. Requests use the `x-cg-pro-api-key` header; the key is never returned to the browser.

- `GET /onchain/networks/solana/pools?include=base_token,quote_token,dex&sort=h24_volume_usd_desc&page=N` supplies pool identity, token/DEX metadata, base-token USD price, `reserve_in_usd` liquidity, `volume_usd.h24`, and `price_change_percentage.h24`. The app scans ranked pages, prefers Raydium/Orca/Meteora, and fills any remaining rows with other Solana pools if the feed does not provide 20 target-DEX pools.
- `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/hour?aggregate=1&limit=30&currency=usd&token=base&include_empty_intervals=true` supplies `[timestamp, open, high, low, close, volume]` candles used by the Donchian and ATR calculations.
- Missing candles are reported as insufficient history. SolScope does not synthesize prices or scores to fill gaps.
- When the pool payload reports `pool_fee_percentage`, that value is used. If absent, a fee tier is parsed from the CoinGecko pool name; if neither is available, the model uses a disclosed 30 bps fallback. Slippage is an estimate based on `reserve_in_usd` and a 50/50 constant-product reserve assumption, not a live router quote or transaction simulation.

## How Solana is used

The market universe is CoinGecko's Solana onchain pool feed, scoped first to Raydium, Orca and Meteora. Phantom or Solflare connects to expose the wallet's public address. A per-wallet watchlist is stored locally in that browser/device; no wallet signature, transaction, or new Solana program is required. Wallet watchlists are personal and are not part of the public decision log.

## Decision and outcome audit

Each successful screen persists one event per pool to the `public.decisions` table, including UTC timestamp, decision (`watch`, `skip`, or `flag`), human-readable reason and the numerical inputs used by the engine. Events are append-only. Marking an old pool `dead` or `rug` writes a separate outcome event and leaves every earlier screening event intact. Outcome labels are user-entered evidence, not an automated rug diagnosis.

The live JSONL export is available at `/decisions.jsonl`. For the source checkout, `npm run export:decisions` writes a snapshot to `decisions.jsonl`; the web server's filesystem is not treated as durable storage.

## Deploy to Vercel (free tier)

1. Create a public GitHub repository named `solscope` under `Rizbartg13`, with the contents of this folder at the repository root. This FreeMilk workspace already has a different `origin`, so the repository could not be created here; see [`REPORT.md`](REPORT.md) for the handoff.
2. Import that GitHub repository into Vercel. Use the free Hobby plan and the Next.js preset.
3. Add `COINGECKO_API_KEY`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` as server environment variables in Vercel Project Settings. Do not use `NEXT_PUBLIC_` prefixes. Redeploy after setting them.
4. Run the Supabase schema once and confirm the public site can screen pools and export `/decisions.jsonl`.

## Images

These two locally drawn UI previews illustrate the intended screen layout. They are not evidence of a live data run; capture actual browser screenshots/GIFs after deployment and replace them before submitting.

![Illustrative SolScope pool watchboard](docs/screenshots/pool-watchboard.svg)

![Illustrative SolScope append-only decision log](docs/screenshots/decision-log.svg)

## Demo video

See [`DEMO-SCRIPT.md`](DEMO-SCRIPT.md) for the timed script (2:45 target, under the 3-minute limit).

## Attribution

**Powered by CoinGecko API** — SolScope uses CoinGecko Onchain pool and OHLCV data. CoinGecko is the source for displayed market prices, liquidity, volume, price changes and hourly candles.

## Risk and limitations

SolScope is a screening and audit tool, not investment advice or an execution venue. Donchian/ATR values are computed from hourly candles; ATR is the simple average of 14 true ranges, candle gaps and API staleness can affect results. Position notional is capped at the entered equity, so actual modeled stop loss may be below the requested risk budget. Slippage is a simplified estimate, and the fee fallback is an assumption rather than a verified pool quote. `dead` and `rug` labels require a human to record an outcome. The public screen and outcome endpoints have a best-effort per-instance in-memory throttle; configure an edge/WAF limit before relying on this for a high-traffic launch. Review all inputs and risks independently.
