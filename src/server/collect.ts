import { solanaDexDepth, type Ticker } from '../engine/depth';
import { QUOTE_MINT, selectHoldings, type Excluded, type HoldingInput, type Settings } from '../engine/report';
import type { CoinGeckoClient } from './coingecko';

export const NATIVE_SOL = '11111111111111111111111111111111';
export const WSOL = 'So11111111111111111111111111111111111111112';
/** CoinGecko lists SOL's DEX markets under wrapped-solana, not solana. */
const DEPTH_COIN_ID: Record<string, string> = { solana: 'wrapped-solana' };
/** Pages of 100 tickers. Stopping early can only undercount depth, which errs pessimistic. */
const MAX_TICKER_PAGES = 4;
const MULTI_CHUNK = 30;

interface Balance {
  address: string;
  token_type: string;
  symbol: string;
  coingecko_coin_id: string | null;
  balance: string;
  price_usd: string | null;
}
interface BalancesResponse {
  data: { attributes: { total_value_usd: string; total_holdings: number; balances: Balance[] } };
}
interface MultiToken {
  attributes: {
    address: string;
    coingecko_coin_id: string | null;
    total_reserve_in_usd: string | null;
    volume_usd?: { h24?: string | null };
  };
}

export interface Collected {
  inputs: HoldingInput[];
  excluded: Excluded;
  wallet: { totalValueUsd: number; totalHoldings: number };
}

const num = (s: string | null | undefined) => {
  const n = Number(s);
  return s === null || s === undefined || s === '' || !Number.isFinite(n) ? null : n;
};

/** Wallet balances joined with Solana DEX depth and volume, for the holdings that will be analysed. */
export async function collect(cg: CoinGeckoClient, address: string, s: Settings): Promise<Collected> {
  const b = await cg.get<BalancesResponse>(`/onchain/wallets/${address}/balances?networks=solana`);

  // Native SOL and wSOL are the same asset when selling: merge them.
  const byMint = new Map<string, { mint: string; symbol: string; coinId: string | null; balance: number; priceUsd: number | null }>();
  for (const x of b.data.attributes.balances) {
    const mint = x.address === NATIVE_SOL ? WSOL : x.address;
    const prev = byMint.get(mint);
    const balance = num(x.balance) ?? 0;
    if (prev) prev.balance += balance;
    else byMint.set(mint, { mint, symbol: mint === WSOL ? 'SOL' : x.symbol, coinId: x.coingecko_coin_id, balance, priceUsd: num(x.price_usd) });
  }

  const { selected, excluded } = selectHoldings([...byMint.values()], s);
  const mints = selected.map((x) => x.h.mint);

  const tokens = new Map<string, MultiToken['attributes']>();
  for (let i = 0; i < mints.length; i += MULTI_CHUNK) {
    const r = await cg.get<{ data: MultiToken[] }>(`/onchain/networks/solana/tokens/multi/${mints.slice(i, i + MULTI_CHUNK).join(',')}`);
    for (const t of r.data) tokens.set(t.attributes.address, t.attributes);
  }

  const inputs = await Promise.all(
    selected.map(async ({ h }): Promise<HoldingInput> => {
      const info = tokens.get(h.mint);
      const coinId = info?.coingecko_coin_id ?? h.coinId;
      const depthUsd = h.mint === QUOTE_MINT || !coinId ? null : await dexDepth(cg, DEPTH_COIN_ID[coinId] ?? coinId, h.mint);
      return {
        mint: h.mint,
        symbol: h.symbol,
        balance: h.balance,
        priceUsd: h.priceUsd,
        depthUsd,
        poolReserveUsd: num(info?.total_reserve_in_usd),
        dailyVolumeUsd: num(info?.volume_usd?.h24),
      };
    }),
  );

  return {
    inputs,
    excluded,
    wallet: { totalValueUsd: num(b.data.attributes.total_value_usd) ?? 0, totalHoldings: b.data.attributes.total_holdings },
  };
}

async function dexDepth(cg: CoinGeckoClient, coinId: string, mint: string): Promise<number | null> {
  const tickers: Ticker[] = [];
  for (let page = 1; page <= MAX_TICKER_PAGES; page++) {
    const r = await cg.get<{ tickers?: Ticker[] }>(`/coins/${encodeURIComponent(coinId)}/tickers?depth=true&page=${page}`);
    const batch = r.tickers ?? [];
    tickers.push(...batch);
    if (batch.length < 100) break;
  }
  const d = solanaDexDepth(tickers, mint);
  return d.markets > 0 ? d.sum : null;
}
