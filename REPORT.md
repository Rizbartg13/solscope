# TASK 023 — SolScope handoff

- Status: REVIEW
- Owner: freemilk
- Brief: Build the SolScope Solana DEX screener, transparent Donchian/ATR risk engine, durable decision log and demo materials.
- Done when: source implementation is present; README, demo script and risk/data limitations are documented; no secret is committed.

## Delivered

- Next.js app source: live CoinGecko Solana pools/OHLCV proxy, Donchian 20 + ATR 14 sizing, fee/slippage estimates, watchlist connect for Phantom/Solflare, append-only Supabase decisions, outcome events and JSONL export.
- Setup, CoinGecko/Solana usage, attribution and two illustrative interface previews: see [`README.md`](README.md).
- Timed demo narration, 2:45: see [`DEMO-SCRIPT.md`](DEMO-SCRIPT.md).

## Publish / repository status

- GitHub repository: `Rizbartg13/freemilk-muse`, with SolScope under `tasks/023-longtail-trading/`. A separate `Rizbartg13/solscope` repository was not created because this workspace already uses the existing remote.
- Public Vercel URL: **not deployed**. Import a repository with this folder at its root into Vercel and add the three server environment variables from `.env.example`; execute `supabase/schema.sql` first.
- Private FreeMilk preview: https://freemilk-muse-2-pjyo--preview.freemilk.app. A browser inspection of the earlier build showed `The string did not match the expected pattern.` from the Supabase configuration. `SUPABASE_URL` was re-registered through the secure key flow; the app now trims and validates its URL, avoids auto-running a screen at page load, and the updated production build is published. Runtime remains unverified until the schema is run.

## Acceptance status

- [x] Distinct Donchian + ATR engine, cost assumptions disclosed, audit events preserve outcomes.
- [x] Setup README and under-3-minute demo script.
- [x] No API key values in source or `.env.example`.
- [x] Next.js production build published to the private FreeMilk preview.
- [ ] 20 live pools verified — do not run until `supabase/schema.sql` has been applied; candle coverage is also unverified.
- [ ] Public log verified — run the Supabase schema and verify the first persisted screening event.
- [ ] 2–4 submission screenshots/GIFs — genuine browser captures of the earlier preview show only empty/error states; checked-in SVGs remain illustrative, so live-data captures are still needed.
- [ ] Public demo URL — Vercel deployment remains outstanding.

## Notes

- A pool disappearing from CoinGecko's ranked pool feed is not automatically called dead or a rug. The UI appends human-entered outcome events so the earlier decisions remain in history.
- The tracked `decisions.jsonl` is an empty initial snapshot. `/decisions.jsonl` exports the live append-only Supabase table; run `npm run export:decisions` to refresh the checked-out snapshot.
