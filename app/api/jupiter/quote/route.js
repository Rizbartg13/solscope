import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SIZES_USD = [100, 250, 500];

function rawTokenAmount(sizeUsd, spotPriceUsd, decimals) {
  const tokens = sizeUsd / spotPriceUsd;
  if (!Number.isFinite(tokens) || tokens <= 0 || tokens >= 1e21) return null;
  const fixed = tokens.toFixed(decimals);
  const [whole, fraction = ""] = fixed.split(".");
  try {
    const base = 10n ** BigInt(decimals);
    return (BigInt(whole) * base + BigInt(fraction.padEnd(decimals, "0") || "0")).toString();
  } catch {
    return null;
  }
}

async function quoteSize(inputMint, amount) {
  const url = new URL("https://lite-api.jup.ag/swap/v1/quote");
  url.searchParams.set("inputMint", inputMint);
  url.searchParams.set("outputMint", USDC_MINT);
  url.searchParams.set("amount", amount);
  url.searchParams.set("slippageBps", "50");
  url.searchParams.set("restrictIntermediateTokens", "true");
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000) });
  const data = await response.json();
  if (!response.ok || !data.outAmount) {
    const error = new Error(data.error || `Jupiter quote returned HTTP ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const inputMint = String(body?.inputMint || "");
  const decimals = body?.decimals === null || body?.decimals === undefined || body?.decimals === "" ? NaN : Number(body.decimals);
  const price = Number(body?.priceUsd);
  const liquidity = Number(body?.liquidityUsd);
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(inputMint) || inputMint === USDC_MINT
    || !Number.isInteger(decimals) || decimals < 0 || decimals > 18
    || !Number.isFinite(price) || price <= 0
    || !Number.isFinite(liquidity) || liquidity <= 0) {
    return NextResponse.json({ error: "This pool is missing a valid base-token mint, decimals, price or liquidity for a read-only quote." }, { status: 400 });
  }

  try {
    const rows = await Promise.all(SIZES_USD.map(async (sizeUsd) => {
      const amount = rawTokenAmount(sizeUsd, price, decimals);
      if (!amount || amount === "0") throw new Error("The token amount is below the available token precision for a quote.");
      const quote = await quoteSize(inputMint, amount);
      const outputUsd = Number(quote.outAmount) / 1_000_000;
      const impactPct = (sizeUsd / (liquidity / 2 + sizeUsd)) * 100;
      return {
        sizeUsd,
        outputUsd,
        quoteVsSpotPct: (outputUsd / sizeUsd - 1) * 100,
        roughSolScopeImpactPct: impactPct,
        roughSolScopeImpactUsd: sizeUsd * impactPct / 100,
        route: (quote.routePlan || []).map((route) => route.swapInfo?.label).filter(Boolean).join(" → ") || "Jupiter route",
        contextSlot: quote.contextSlot || null,
      };
    }));
    return NextResponse.json({ provider: "Jupiter", outputSymbol: "USDC", quotedAt: new Date().toISOString(), quotes: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Jupiter quote is unavailable. Try again later." }, { status: error.status === 429 ? 429 : 502 });
  }
}
