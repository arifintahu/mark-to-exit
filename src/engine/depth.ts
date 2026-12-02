/** Subset of a CoinGecko /coins/{id}/tickers?depth=true ticker that the engine reads. */
export interface Ticker {
  base: string;
  target: string;
  market: { identifier: string; name: string };
  cost_to_move_down_usd?: number | null;
  cost_to_move_up_usd?: number | null;
  converted_volume?: { usd?: number | null };
  is_anomaly?: boolean;
  is_stale?: boolean;
}

export interface DexDepth {
  /** Sum of 2% sell-side depth (USD) over usable Solana DEX markets. */
  sum: number;
  /** Deepest single market, for comparing aggregation assumptions. */
  max: number;
  markets: number;
}

/**
 * Solana DEX markets are the tickers whose base is the token's mint
 * (CoinGecko upper-cases it). CEX tickers use a symbol, so they drop out.
 */
export function solanaDexDepth(tickers: Ticker[], mint: string): DexDepth {
  const m = mint.toUpperCase();
  let sum = 0;
  let max = 0;
  let markets = 0;
  for (const t of tickers) {
    if (t.base.toUpperCase() !== m || t.is_anomaly || t.is_stale) continue;
    const d = t.cost_to_move_down_usd;
    if (typeof d !== 'number' || !Number.isFinite(d) || d <= 0) continue;
    sum += d;
    max = Math.max(max, d);
    markets++;
  }
  return { sum, max, markets };
}
