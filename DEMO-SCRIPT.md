# SolScope demo v4 — target 2:45

Record one continuous capture from the existing production deployment: https://solscope-puce.vercel.app. Use the live build after Brief 029 is deployed. Show only data and outcomes visible in the app; if validation n is zero or below five, keep that visible and do not imply predictive proof.

| Time | Screen / action | Narration |
|---|---|---|
| 0:00–0:15 | Landing, Solana badge and build-window disclosure. | “SolScope is a Solana DEX risk screener and audit log. It reports its evidence and limits instead of promising returns.” |
| 0:15–0:38 | Show remaining runs; click Run screen and point out the pool source, screen timestamp and origin. | “Manual runs are logged as manual. A daily scheduled run also expands the candidate universe through CoinGecko's Solana megafilter; it is labeled scheduled, never organic.” |
| 0:38–1:00 | Point to Score v1, WATCH, FLAG · MODEL and FLAG · RULE. | “Score v1 is frozen at 65 percent Donchian and 35 percent ATR. Rule exclusions such as low liquidity or short candle history are separated from model risk flags. The score has not been calibrated.” |
| 1:00–1:22 | Show rough slippage copy; open one pool's Jupiter quote preview and compare the three sizes. | “The reserve-based constant-product number is a rough illustration, not appropriate for CLMM or DLMM liquidity and not used for sizing. Jupiter provides a separate read-only route quote; no swap is built or signed.” |
| 1:22–1:55 | Open Decision log; show total rows, unique pools, validated and unresolved counts, then one event's source and outcome fields. | “Each decision keeps its original inputs and score. After 24 hours, actual CoinGecko hourly prices and a timely reserve snapshot are added. Missing data stays unresolved; the app does not guess.” |
| 1:55–2:20 | Show validation panel: FLAG · MODEL, SKIP, WATCH and eligible baseline. Point to n for each metric. | “The panel compares only the same eligible universe and reduces repeated screens to unique pools. Small n is explicit; current results are an initial evaluation, not proof that the score predicts returns.” |
| 2:20–2:40 | Show 50/50, 65/35 and 80/20 initial evaluation and the log export. | “The alternative weights use stored Donchian and ATR components. Score v1 remains unchanged, and these measurements are descriptive rather than calibrated.” |
| 2:40–2:45 | End on the audit log and attribution. | “SolScope: measure the setup, show the risk, keep the record.” |

**Recording check:** never call an unresolved row validated; show the unique-pool n beside every median; do not describe prize totals as cash; and say “last data” when the rate-limit fallback appears. The exact build-window disclosure is “Built 1–15 Dec 2026 for the Long Tail hackathon.”
