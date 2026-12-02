# SolScope demo script — target 2:45

Record a single continuous desktop/browser capture. Keep the total runtime under 3:00. Use a configured demo instance with live CoinGecko data, Supabase logging, and a Phantom or Solflare wallet available before recording.

| Time | Screen / action | Narration |
|---|---|---|
| 0:00–0:15 | SolScope landing, show Solana badge and CoinGecko attribution. | “SolScope is a Solana DEX risk screener for Raydium, Orca and Meteora. It is built to show the inputs and risks behind a screening decision—not to promise returns.” |
| 0:15–0:35 | Click Phantom or Solflare connect; show shortened wallet address. | “The wallet connection only reads my public address. My watchlist is stored locally for this wallet; no signature or transaction is requested.” |
| 0:35–1:00 | Run screen; show pool prices, liquidity, 24-hour volume and change. | “These pool metrics and hourly candles come from CoinGecko's Solana Onchain API. The API key stays server-side. The page labels the DEX and shows the latest screen time.” |
| 1:00–1:30 | Point at a pool's Donchian state, setup score, ATR and risk-size cells; open formula note. | “The engine compares price with the prior 20 hourly highs and lows, calculates a 14-true-range simple-average ATR, and sizes a position with a two-ATR stop, capped at account equity so no leverage is assumed. The setup score is explicitly 65 percent Donchian position and 35 percent ATR risk—not a generic unexplained rating.” |
| 1:30–1:48 | Explain fee/impact estimate and flag/watch reason. | “Fee uses CoinGecko's pool fee when available; otherwise the row discloses a 30-basis-point fallback. Price impact is a constant-product estimate from CoinGecko reserves, not a live swap quote. The decision text shows the actual threshold and numbers.” |
| 1:48–2:03 | Add a pool to the wallet watchlist and show it saved. | “I can save a pool to my wallet-specific local watchlist. This is a personal convenience, separate from the public audit trail.” |
| 2:03–2:28 | Open Decision log; show timestamp, reason, metrics; download `decisions.jsonl`. | “Every screen is persisted before it is shown. The public log includes the timestamp, decision, reason and underlying metrics. The JSONL download is generated from the same append-only Supabase records.” |
| 2:28–2:40 | Open an event's outcome form, record `dead` or `rug` with a short evidence note; show new event. | “If a pool later dies or is confirmed as a rug, I append an outcome event. Earlier decisions remain visible, so the record does not silently discard failed pools.” |
| 2:40–2:45 | End on the log and attribution. | “SolScope: measure the setup, show the risk, keep the record. Powered by CoinGecko API.” |

**Before recording:** replace the example outcome note with a verified pool outcome; never claim a rug without evidence. If the app has fewer than 20 target-DEX pools in the current CoinGecko pages, mention the on-screen coverage note rather than implying all 20 are Raydium/Orca/Meteora.
