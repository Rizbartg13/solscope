"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { decisionCategory, outcomeData } from "../lib/validation.js";

const DEX_FILTERS = ["All DEXes", "Raydium", "Orca", "Meteora"];
const OUTCOMES = ["active", "dead", "rug", "recovered"];
const EMPTY_SUMMARY = {
  totalRows: 0, uniquePools: 0, validatedRows: 0, unresolvedRows: 0, pendingRows: 0,
  ruleFlags: 0, modelFlags: 0, eligiblePools: 0,
  categories: {}, weights: [],
};

function hasNumber(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

function money(value, digits = 2) {
  if (!hasNumber(value)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits }).format(Number(value));
}

function compactMoney(value) {
  if (!hasNumber(value)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(Number(value));
}

function percent(value, digits = 2) {
  if (!hasNumber(value)) return "—";
  return `${Number(value) > 0 ? "+" : ""}${Number(value).toFixed(digits)}%`;
}

function labelForDecision(decision, reason = "", metrics = {}) {
  if (decision === "watch") return "WATCH";
  if (decision === "skip") return "SKIP";
  if (decision === "outcome") return "OUTCOME";
  if (decision === "flag") return decisionCategory({ decision, reason, metrics }) === "flag_rule" ? "FLAG · RULE" : "FLAG · MODEL";
  return String(decision || "").toUpperCase();
}

function originLabel(origin) {
  const value = origin || "manual";
  return value === "scheduled" ? "Scheduled" : value === "demo" ? "Demo" : "Manual";
}

function timeLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function clockLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
}

function countdownLabel(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function StatCard({ label, value, detail, tone }) {
  return <div className={`stat-card ${tone || ""}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function Metric({ label, value }) {
  return <span className="event-metric"><small>{label}</small><strong>{value}</strong></span>;
}

function AuditStrip({ summary }) {
  return (
    <section className="audit-strip" aria-label="Decision and outcome counts">
      <AuditCount label="DECISION ROWS" value={summary.totalRows || 0} />
      <AuditCount label="UNIQUE POOLS n" value={summary.uniquePools || 0} />
      <AuditCount label="VALIDATED" value={summary.validatedRows || 0} />
      <AuditCount label="UNRESOLVED" value={summary.unresolvedRows || 0} />
    </section>
  );
}

function AuditCount({ label, value }) {
  return <div><small>{label}</small><strong>{value}</strong></div>;
}

function showMedian(metric, digits = 2, currency = false) {
  if (!metric || metric.n === 0 || metric.median === null) return "n/a · n=0 pools";
  const value = currency ? money(metric.median, 2) : percent(metric.median, digits);
  return `${value} · n=${metric.n} pools`;
}

function ValidationPanel({ summary }) {
  const categories = summary.categories || {};
  const cards = [
    ["FLAG · MODEL", categories.flag_model],
    ["SKIP", categories.skip],
    ["WATCH", categories.watch],
    ["ELIGIBLE BASELINE", categories.baseline],
  ];
  return (
    <section className="validation-panel">
      <div className="validation-heading"><div><span className="section-kicker">INITIAL EVALUATION · SCORE v1</span><h3>24-hour outcome validation</h3></div><span className="sample-note">n = unique pools</span></div>
      <p className="validation-method">24h close-to-close return, worst hourly low from the starting close, and reserve_in_usd change. Only complete CoinGecko windows from the eligible universe (≥$250k liquidity and ≥21 candles) enter medians; rule/exclusion flags are excluded.</p>
      <div className="validation-grid">
        {cards.map(([label, group]) => (
          <article className="validation-card" key={label}>
            <strong>{label}</strong><small>{group?.pools || 0} unique pools in category · {group?.validatedPools || 0} with complete outcomes</small>
            <Metric label="MEDIAN 24H RETURN" value={showMedian(group?.values?.return)} />
            <Metric label="MEDIAN MAX DRAWDOWN" value={showMedian(group?.values?.drawdown)} />
            <Metric label="MEDIAN LIQUIDITY Δ" value={showMedian(group?.values?.liquidityUsd, 2, true)} />
            <Metric label="MEDIAN LIQUIDITY Δ %" value={showMedian(group?.values?.liquidityPct)} />
          </article>
        ))}
      </div>
      <div className="weight-evaluation">
        <div><strong>Stored-component weight comparison</strong><small>Initial evaluation only — not calibration or predictive proof.</small></div>
        <div className="weight-list">{(summary.weights || []).map((item) => (
          <span key={item.weights}><b>{item.weights}</b><small>Donchian / ATR · r {item.correlation === null ? "n/a" : Number(item.correlation).toFixed(2)} · n={item.n} pools</small></span>
        ))}</div>
      </div>
      <p className="validation-caveat">Score v1 stays frozen at 65% Donchian + 35% ATR. Small samples (especially fewer than 5 unique pools) are descriptive only; repeated rows for one pool do not increase n. The eligible baseline uses the same screened universe.</p>
    </section>
  );
}

function OutcomeAudit({ event }) {
  const outcome = outcomeData(event);
  if (outcome?.status === "manual") {
    return <div className="outcome-recorded">Manual outcome: <strong>{outcome.type}</strong>{event.outcome_note ? ` — ${event.outcome_note}` : ""}</div>;
  }
  if (!outcome) {
    const dueAt = new Date(new Date(event.created_at).getTime() + 24 * 60 * 60 * 1000);
    const due = dueAt.getTime() <= Date.now() ? "Awaiting scheduled CoinGecko audit" : `24h observation due ${timeLabel(dueAt.toISOString())}`;
    return <div className="outcome-audit pending"><strong>Outcome pending</strong><span>{due}; no outcome has been inferred yet.</span></div>;
  }
  return (
    <div className={`outcome-audit ${outcome.status}`}>
      <strong>{outcome.status === "validated" ? "24h outcome validated" : "24h outcome unresolved"}</strong>
      <div className="outcome-values">
        <Metric label="24H RETURN" value={percent(outcome.return_24h_pct)} />
        <Metric label="MAX DRAWDOWN" value={percent(outcome.max_drawdown_24h_pct)} />
        <Metric label="LIQUIDITY Δ" value={money(outcome.liquidity_change_usd)} />
        <Metric label="LIQUIDITY Δ %" value={percent(outcome.liquidity_change_pct)} />
      </div>
      <span>{event.outcome_note || outcome.missing}</span>
    </div>
  );
}

function JupiterQuotePreview({ pool, onClose }) {
  const [quotes, setQuotes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [requested, setRequested] = useState(false);

  async function requestQuotes() {
    setLoading(true);
    setError("");
    setQuotes([]);
    setRequested(true);
    try {
      const response = await fetch("/api/jupiter/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputMint: pool.baseTokenAddress, decimals: pool.baseTokenDecimals, priceUsd: pool.priceUsd, liquidityUsd: pool.liquidityUsd }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Jupiter quote is unavailable.");
      setQuotes(data.quotes || []);
    } catch (quoteError) {
      setError(quoteError.message || "Jupiter quote is unavailable. Try again later.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="jupiter-panel">
      <div className="jupiter-heading"><div><span className="section-kicker">READ-ONLY ROUTER PREVIEW</span><h3>{pool.name} · {pool.dexName}</h3><p>Sell-side quote to USDC for fixed $100 / $250 / $500 spot-notional sizes. No transaction is built, signed or submitted.</p></div><button className="quiet-button" onClick={onClose}>Close</button></div>
      {!requested && <button className="quote-request" onClick={requestQuotes}>Request Jupiter quotes</button>}
      {loading && <p className="quote-status">Fetching three live Jupiter route quotes…</p>}
      {error && <p className="quote-error">{error}</p>}
      {!!quotes.length && <div className="quote-results">
        {quotes.map((quote) => <article className="quote-card" key={quote.sizeUsd}>
          <strong>{money(quote.sizeUsd)} spot notional</strong>
          <span>Jupiter output <b>{money(quote.outputUsd, 4)} USDC</b></span>
          <span>Quote vs CoinGecko spot <b>{percent(quote.quoteVsSpotPct, 3)}</b></span>
          <span>SolScope rough impact <b>{Number(quote.roughSolScopeImpactPct).toFixed(4)}% · {Number(quote.roughSolScopeImpactUsd).toFixed(4)} USD</b></span>
          <small>{quote.route} · slot {quote.contextSlot || "—"}</small>
        </article>)}
      </div>}
      <small className="quote-footnote">Quote-versus-spot is a live comparison, not realized slippage or calibration. SolScope’s reserve model is a rough constant-product illustration and is not appropriate for CLMM/DLMM pools or position sizing.</small>
    </section>
  );
}

function PoolRow({ pool, wallet, watched, onWatch, onQuote }) {
  const change = Number(pool.change24hPct);
  const changeTone = hasNumber(pool.change24hPct) ? (change >= 0 ? "positive" : "negative") : "";
  const state = pool.donchian?.state?.replaceAll("_", " ") || "no history";
  return (
    <tr>
      <td className="pool-name-cell"><strong>{pool.baseSymbol}/{pool.quoteSymbol}</strong><small>{pool.name}</small><span className="dex-label">{pool.dexName}</span></td>
      <td className="mono">{money(pool.priceUsd, 6)}</td>
      <td>{compactMoney(pool.volume24hUsd)}</td>
      <td>{compactMoney(pool.liquidityUsd)}</td>
      <td className={changeTone}>{percent(pool.change24hPct)}</td>
      <td><span className={`signal-state ${pool.donchian?.state || "missing"}`}>{state}</span><small className="cell-sub">{pool.setupScore === null ? "score —" : `Score v1 ${pool.setupScore} · D ${pool.donchian.score.toFixed(0)}`}</small></td>
      <td><strong>{percent(pool.atr?.pct)}</strong><small className="cell-sub">{pool.atr ? `${pool.atr.band} · ${money(pool.atr.usd, 8)}` : "insufficient candles"}</small></td>
      <td><strong>{money(pool.sizing?.positionUsd)}</strong><small className="cell-sub">risk {money(pool.sizing?.riskUsd)} · {pool.sizing?.riskPercent}%</small></td>
      <td><strong>{pool.costs?.totalUsd === null ? "—" : money(pool.costs.totalUsd, 4)}</strong><small className="cell-sub">fee {pool.costs?.feeBps ?? "—"} bps · rough impact {pool.costs?.slippageBps ?? "—"} bps</small></td>
      <td><span className={`decision-badge ${pool.decision}`}>{labelForDecision(pool.decision, pool.reason, { liquidity_usd: pool.liquidityUsd, candles_count: pool.candlesCount })}</span><small className="cell-sub reason-tip" title={pool.reason}>{pool.reason}</small></td>
      <td><button className="quote-row-button" onClick={onQuote}>Jupiter quote</button><button className={watched ? "watch-button saved" : "watch-button"} onClick={onWatch} aria-label={wallet ? (watched ? "Remove from watchlist" : "Add to watchlist") : "Connect a wallet to use watchlist"}>{watched ? "Saved" : "+ Watch"}</button></td>
    </tr>
  );
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState("pools");
  const [pools, setPools] = useState([]);
  const [events, setEvents] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [dexFilter, setDexFilter] = useState("All DEXes");
  const [equityUsd, setEquityUsd] = useState("10000");
  const [riskPercent, setRiskPercent] = useState("1");
  const [screenedAt, setScreenedAt] = useState(null);
  const [lastKnownAt, setLastKnownAt] = useState(null);
  const [screenNote, setScreenNote] = useState("");
  const [rateLimitFallback, setRateLimitFallback] = useState(null);
  const [screenError, setScreenError] = useState("");
  const [screenLoading, setScreenLoading] = useState(false);
  const [runsRemaining, setRunsRemaining] = useState(3);
  const [retryCountdown, setRetryCountdown] = useState(0);
  const [logError, setLogError] = useState("");
  const [wallet, setWallet] = useState(null);
  const [walletError, setWalletError] = useState("");
  const [watchlist, setWatchlist] = useState([]);
  const [outcomeTarget, setOutcomeTarget] = useState(null);
  const [outcomeDrafts, setOutcomeDrafts] = useState({});
  const [savingOutcome, setSavingOutcome] = useState(false);
  const [quotePool, setQuotePool] = useState(null);
  const initialLoadStarted = useRef(false);

  async function loadEvents() {
    setLogError("");
    try {
      const response = await fetch("/api/decisions", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load the decision log.");
      setEvents(data.decisions || []);
      setSummary(data.summary || EMPTY_SUMMARY);
    } catch (error) {
      setLogError(error.message || "Could not load the decision log.");
    }
  }

  async function refreshRateStatus() {
    try {
      const response = await fetch("/api/screen", { cache: "no-store" });
      const data = await response.json();
      if (response.ok) {
        setRunsRemaining(data.remaining ?? 3);
        setRetryCountdown(Math.max(0, Number(data.retryAfter) || 0));
        setLastKnownAt(data.lastScreen?.screenedAt || null);
      }
    } catch {
      // Rate status is best-effort; the POST response remains authoritative for its instance.
    }
  }

  useEffect(() => {
    if (initialLoadStarted.current) return;
    initialLoadStarted.current = true;
    const savedWallet = window.localStorage.getItem("solscope_wallet");
    if (savedWallet) setWallet(savedWallet);
    void loadEvents();
    void refreshRateStatus();
  }, []);

  useEffect(() => {
    if (!wallet) {
      setWatchlist([]);
      return;
    }
    try {
      setWatchlist(JSON.parse(window.localStorage.getItem(`solscope_watchlist_${wallet}`) || "[]"));
    } catch {
      setWatchlist([]);
    }
  }, [wallet]);

  const countdownActive = retryCountdown > 0;
  useEffect(() => {
    if (!countdownActive) return undefined;
    const timer = window.setInterval(() => setRetryCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [countdownActive]);

  async function runScreen() {
    setScreenLoading(true);
    setScreenError("");
    setScreenNote("");
    setRateLimitFallback(null);
    try {
      const response = await fetch("/api/screen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ equityUsd: Number(equityUsd), riskPercent: Number(riskPercent) }),
      });
      const data = await response.json();
      if (response.status === 429) {
        const wait = Math.max(1, Number(data.retryAfter || response.headers.get("Retry-After")) || 1);
        setRunsRemaining(0);
        setRetryCountdown(wait);
        setRateLimitFallback({ screenedAt: data.lastScreen?.screenedAt || null, hasSnapshot: Boolean(data.lastScreen?.pools?.length) });
        if (data.lastScreen?.pools?.length) {
          setPools(data.lastScreen.pools);
          setScreenedAt(data.lastScreen.screenedAt);
        }
        await loadEvents();
        return;
      }
      if (!response.ok) throw new Error(data.error || "Screening failed.");
      setPools(data.pools || []);
      setScreenedAt(data.screenedAt || new Date().toISOString());
      setLastKnownAt(data.screenedAt || null);
      setRateLimitFallback(null);
      setScreenNote(data.note || "");
      setRunsRemaining(data.remaining ?? Math.max(0, runsRemaining - 1));
      setRetryCountdown(Math.max(0, Number(data.retryAfter) || 0));
      await loadEvents();
    } catch (error) {
      setScreenError(error.message || "Screening failed.");
      await loadEvents();
    } finally {
      setScreenLoading(false);
    }
  }

  function connectWallet(providerName) {
    setWalletError("");
    try {
      const provider = providerName === "Phantom"
        ? (window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null))
        : (window.solflare || (window.solana?.isSolflare ? window.solana : null));
      if (!provider?.connect) {
        throw new Error(`${providerName} was not detected. Open SolScope in the wallet browser or install its browser extension.`);
      }
      Promise.resolve(provider.connect()).then((result) => {
        const address = result?.publicKey?.toString?.() || provider.publicKey?.toString?.();
        if (!address) throw new Error("Wallet connected without returning a public key.");
        setWallet(address);
        window.localStorage.setItem("solscope_wallet", address);
      }).catch((error) => setWalletError(error.message || "Wallet connection was cancelled."));
    } catch (error) {
      setWalletError(error.message || "Wallet connection failed.");
    }
  }

  function disconnectWallet() {
    setWallet(null);
    setWatchlist([]);
    window.localStorage.removeItem("solscope_wallet");
  }

  function toggleWatch(pool) {
    if (!wallet) {
      setWalletError("Connect Phantom or Solflare to keep a personal watchlist on this device.");
      return;
    }
    const exists = watchlist.some((item) => item.address === pool.address);
    const next = exists ? watchlist.filter((item) => item.address !== pool.address) : [...watchlist, { address: pool.address, name: pool.name, dexName: pool.dexName }];
    setWatchlist(next);
    window.localStorage.setItem(`solscope_watchlist_${wallet}`, JSON.stringify(next));
  }

  async function saveOutcome(event) {
    const draft = outcomeDrafts[event.id] || { outcome: "dead", note: "" };
    setSavingOutcome(true);
    setLogError("");
    try {
      const response = await fetch("/api/decisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pool_address: event.pool_address,
          pool_name: event.pool_name,
          dex_name: event.dex_name,
          source_decision_id: event.id,
          outcome: draft.outcome,
          note: draft.note,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not record outcome.");
      setOutcomeTarget(null);
      await loadEvents();
    } catch (error) {
      setLogError(error.message || "Could not record outcome.");
    } finally {
      setSavingOutcome(false);
    }
  }

  const visiblePools = useMemo(() => {
    if (dexFilter === "All DEXes") return pools;
    return pools.filter((pool) => pool.dexName.toLowerCase().includes(dexFilter.toLowerCase()));
  }, [pools, dexFilter]);

  const counts = useMemo(() => ({
    total: pools.length,
    watch: pools.filter((pool) => pool.decision === "watch").length,
    flagsModel: pools.filter((pool) => decisionCategory({ decision: pool.decision, reason: pool.reason, metrics: { liquidity_usd: pool.liquidityUsd, candles_count: pool.candlesCount } }) === "flag_model").length,
    flagsRule: pools.filter((pool) => decisionCategory({ decision: pool.decision, reason: pool.reason, metrics: { liquidity_usd: pool.liquidityUsd, candles_count: pool.candlesCount } }) === "flag_rule").length,
    scored: pools.filter((pool) => pool.setupScore !== null).length,
  }), [pools]);

  const addressLabel = wallet ? `${wallet.slice(0, 4)}…${wallet.slice(-4)}` : "Connect wallet";
  const logDecisionRows = events.filter((event) => event.decision !== "outcome");

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="SolScope home">
          <span className="brand-mark">S</span>
          <span><strong>solscope</strong><small>MARKET RISK CONSOLE</small></span>
        </a>
        <div className="topbar-right">
          <span className="network-pill"><i /> SOLANA MAINNET</span>
          {wallet ? (
            <button className="wallet-button connected" onClick={disconnectWallet}><span className="wallet-dot" />{addressLabel}<span className="disconnect-label">Disconnect</span></button>
          ) : (
            <div className="wallet-actions">
              <button className="wallet-button" onClick={() => connectWallet("Phantom")}>Phantom</button>
              <button className="wallet-button wallet-secondary" onClick={() => connectWallet("Solflare")}>Solflare</button>
            </div>
          )}
        </div>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow"><span className="live-dot" /> LIVE ONCHAIN POOL SCREENING</div>
          <h1>Risk first.<br /><em>Numbers in the open.</em></h1>
          <p>Donchian and ATR risk screening, explicit rule exclusions, and a 24-hour outcome audit. Every screen leaves an auditable decision.</p>
          <div className="hero-meta"><span>Raydium</span><span>Orca</span><span>Meteora</span><span className="meta-divider" /> Powered by CoinGecko API</div>
        </div>
        <div className="hero-stamp">
          <span className="stamp-label">SCREENING ENGINE</span>
          <div className="stamp-metric"><strong>20<span>h</span></strong><small>DONCHIAN WINDOW</small></div>
          <div className="stamp-rule" />
          <div className="stamp-metric"><strong>14<span>h</span></strong><small>ATR LOOKBACK</small></div>
        </div>
      </section>

      <nav className="tabbar" aria-label="Main navigation">
        <button className={activeTab === "pools" ? "tab active" : "tab"} onClick={() => setActiveTab("pools")}>Pool screener <span>{counts.total || "—"}</span></button>
        <button className={activeTab === "log" ? "tab active" : "tab"} onClick={() => { setActiveTab("log"); loadEvents(); }}>Decision log <span>{summary.totalRows || 0}</span></button>
        <div className="tabbar-end">{screenedAt ? `Last screen ${timeLabel(screenedAt)}` : lastKnownAt ? `Last recorded ${timeLabel(lastKnownAt)}` : "Awaiting first screen"}</div>
      </nav>

      {walletError && <div className="notice warning"><span>!</span>{walletError}<button onClick={() => setWalletError("")} aria-label="Dismiss">×</button></div>}

      {activeTab === "pools" ? (
        <>
          <AuditStrip summary={summary} />
          <section className="stats-grid">
            <StatCard label="POOLS SCREENED" value={screenLoading && !pools.length ? "…" : counts.total} detail="CoinGecko Solana pool feed" />
            <StatCard label="WATCH" value={counts.watch} detail="Donchian upside + ATR checks" tone="green" />
            <StatCard label="FLAG · MODEL" value={counts.flagsModel} detail="Donchian / ATR risk signals" tone="amber" />
            <StatCard label="FLAG · RULE" value={counts.flagsRule} detail="Liquidity floor / candle exclusion" />
            <StatCard label="SCORED" value={`${counts.scored}/${counts.total || 0}`} detail="Needs ≥21 hourly candles" />
          </section>

          <section className="control-panel">
            <div className="control-intro"><span className="section-kicker">RISK BUDGET</span><strong>Size the stop before the setup.</strong></div>
            <label className="field"><span>Account equity</span><div className="input-wrap"><b>$</b><input type="number" min="100" step="100" value={equityUsd} onChange={(event) => setEquityUsd(event.target.value)} aria-label="Account equity in USD" /></div></label>
            <label className="field risk-field"><span>Risk per trade <b>{riskPercent}%</b></span><input type="range" min="0.1" max="5" step="0.1" value={riskPercent} onChange={(event) => setRiskPercent(event.target.value)} aria-label="Risk percent per trade" /></label>
            <button className="primary-button" onClick={runScreen} disabled={screenLoading}><span className={screenLoading ? "spinner" : "refresh-icon"}>{screenLoading ? "" : "↻"}</span>{screenLoading ? "Screening…" : "Run screen"}</button>
          </section>
          <div className="allowance-line"><strong>Runs left {runsRemaining}/3 per 10 min</strong>{runsRemaining === 0 && retryCountdown > 0 ? <span>Next run in {countdownLabel(retryCountdown)}</span> : <span>Allowance shown for this server instance; 429 retry time is authoritative.</span>}</div>
          <div className="formula-note"><strong>Score v1 (frozen):</strong> 65% Donchian position + 35% ATR risk score. Position size = min(equity, (equity × risk %) ÷ (2 × ATR)); no leverage is assumed. Fees use the reported pool fee when available or a disclosed 30 bps fallback. Slippage is a rough 50/50 constant-product illustration only; it is unsuitable for Orca/Meteora CLMM/DLMM pools and is not used for sizing.</div>

          {screenError && <div className="notice error"><strong>Screen unavailable</strong><span>{screenError}</span><small>Check the server-side CoinGecko and Supabase environment variables, then apply supabase/schema.sql.</small></div>}
          {screenNote && <div className="notice info"><span>i</span>{screenNote}</div>}
          {rateLimitFallback && <div className="notice info"><span>i</span>Rate limit reached (3 runs / 10 minutes). {rateLimitFallback.hasSnapshot ? `Showing last data from ${clockLabel(rateLimitFallback.screenedAt)} (not fresh).` : "No previous screening is available."} Next run in {countdownLabel(retryCountdown)}.</div>}
          {logError && <div className="notice error"><strong>Decision log</strong><span>{logError}</span></div>}

          <section className="table-section">
            <div className="section-heading">
              <div><span className="section-kicker">SOLANA / ONCHAIN</span><h2>Pool watchboard</h2><p>Market figures and hourly OHLCV are sourced from CoinGecko; no synthetic market feed.</p></div>
              <div className="dex-filters" role="group" aria-label="Filter by DEX">
                {DEX_FILTERS.map((filter) => <button key={filter} className={dexFilter === filter ? "filter-chip selected" : "filter-chip"} onClick={() => setDexFilter(filter)}>{filter}</button>)}
              </div>
            </div>
            {quotePool && <JupiterQuotePreview key={quotePool.address} pool={quotePool} onClose={() => setQuotePool(null)} />}
            <div className="table-scroll">
              <table className="pool-table">
                <thead><tr><th>POOL / DEX</th><th>PRICE</th><th>24H VOLUME</th><th>LIQUIDITY</th><th>24H</th><th>DONCHIAN / SCORE</th><th>ATR(14)</th><th>RISK SIZE</th><th>FEE + ROUGH IMPACT</th><th>DECISION</th><th>QUOTE / WATCH</th></tr></thead>
                <tbody>
                  {visiblePools.map((pool) => <PoolRow key={pool.address} pool={pool} wallet={wallet} watched={watchlist.some((item) => item.address === pool.address)} onWatch={() => toggleWatch(pool)} onQuote={() => setQuotePool(pool)} />)}
                  {!visiblePools.length && <tr><td colSpan="11" className="empty-cell">{screenLoading ? "Fetching CoinGecko pools and hourly candles…" : pools.length ? "No pools match this DEX filter." : "Run a screen to load live Solana pool data."}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="table-footer"><span>Showing {visiblePools.length} of {pools.length} screened pools</span><span>Score v1 · Donchian 20 · ATR 14 · 2×ATR stop</span></div>
          </section>

          <section className="watchlist-panel">
            <div><span className="section-kicker">PERSONAL · THIS DEVICE</span><h2>Your wallet watchlist</h2><p>{wallet ? `Saved locally for ${addressLabel}. Wallet connection is read-only; no signing or transaction.` : "Connect Phantom or Solflare to save pools to a wallet-specific local watchlist."}</p></div>
            <div className="watchlist-items">{watchlist.length ? watchlist.map((item) => <span key={item.address} className="watch-pill">{item.name}<small>{item.dexName}</small></span>) : <span className="watch-empty">No pools saved yet</span>}</div>
          </section>
        </>
      ) : (
        <section className="log-section">
          <div className="section-heading log-heading">
            <div><span className="section-kicker">APPEND-ONLY DECISION HISTORY</span><h2>Decision log</h2><p>Decision rows retain their original score and inputs; automated 24h outcomes fill once when actual CoinGecko observations exist. Manual evidence is recorded as a separate event.</p></div>
            <a className="export-button" href="/decisions.jsonl" download>Download decisions.jsonl <span>↓</span></a>
          </div>
          <AuditStrip summary={summary} />
          <ValidationPanel summary={summary} />
          {logError && <div className="notice error"><strong>Decision log</strong><span>{logError}</span></div>}
          {!logDecisionRows.length ? <div className="empty-log"><div className="empty-mark">≋</div><strong>No recorded decisions yet</strong><p>After Supabase is configured and its schema is installed, run a screen. Successful runs are stored before results appear.</p></div> : (
            <div className="event-list">
              {events.map((event) => {
                const draft = outcomeDrafts[event.id] || { outcome: "dead", note: "" };
                return (
                  <article className="event-card" key={event.id}>
                    <div className="event-topline"><span className={`decision-badge ${event.decision}`}>{labelForDecision(event.decision, event.reason, event.metrics)}</span><time>{timeLabel(event.created_at)}</time><span className="origin-label">{originLabel(event.origin || event.metrics?.origin)}</span><span className="event-dex">{event.dex_name}</span></div>
                    <div className="event-main"><div><h3>{event.pool_name}</h3><code>{event.pool_address}</code></div><p>{event.reason}</p></div>
                    {event.decision !== "outcome" && <div className="event-metrics"><Metric label="Price" value={money(event.metrics?.price_usd, 6)} /><Metric label="Liquidity" value={compactMoney(event.metrics?.liquidity_usd)} /><Metric label="24h volume" value={compactMoney(event.metrics?.volume_24h_usd)} /><Metric label="Donchian" value={event.metrics?.donchian?.state?.replaceAll("_", " ") || "not scored"} /><Metric label="ATR(14)" value={percent(event.metrics?.atr?.pct)} /><Metric label="Score v1 · 65/35" value={event.metrics?.setup_score ?? "—"} /></div>}
                    {event.decision !== "outcome" && <OutcomeAudit event={event} />}
                    {event.decision === "outcome" && <div className="outcome-recorded">Recorded manual evidence: <strong>{outcomeData(event)?.type || "outcome"}</strong>{event.outcome_note ? ` — ${event.outcome_note}` : ""}</div>}
                    {event.decision !== "outcome" && <div className="event-actions">
                      {outcomeTarget === event.id ? (
                        <div className="outcome-form">
                          <select value={draft.outcome} onChange={(e) => setOutcomeDrafts({ ...outcomeDrafts, [event.id]: { ...draft, outcome: e.target.value } })} aria-label="Pool outcome">
                            {OUTCOMES.map((outcome) => <option key={outcome} value={outcome}>{outcome}</option>)}
                          </select>
                          <input value={draft.note} maxLength={500} placeholder="Evidence / note (optional)" onChange={(e) => setOutcomeDrafts({ ...outcomeDrafts, [event.id]: { ...draft, note: e.target.value } })} aria-label="Outcome evidence" />
                          <button onClick={() => saveOutcome(event)} disabled={savingOutcome}>{savingOutcome ? "Saving…" : "Append manual evidence"}</button>
                          <button className="quiet-button" onClick={() => setOutcomeTarget(null)}>Cancel</button>
                        </div>
                      ) : <button className="record-outcome" onClick={() => setOutcomeTarget(event.id)}>Add manual pool evidence +</button>}
                    </div>}
                  </article>
                );
              })}
            </div>
          )}
          {logDecisionRows.length >= 500 && <p className="log-limit-note">Showing the 500 most recent decision rows; audit counts and medians use the full stored history.</p>}
        </section>
      )}

      <footer className="footer"><div><strong>SolScope</strong><span>Trading &amp; Financial Markets · Long Tail Hackathon</span><span>Built 1–15 Dec 2026 for the Long Tail hackathon.</span></div><div><a href="https://www.coingecko.com/en/api/documentation" target="_blank" rel="noreferrer">Powered by CoinGecko API</a><span>For research only · Not financial advice</span></div></footer>
    </main>
  );
}
