import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS, QUOTE_MINT } from '../engine/report';
import type { CoinGeckoClient } from './coingecko';
import { NATIVE_SOL, WSOL, collect } from './collect';

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const NOID = 'NoId111111111111111111111111111111111111111';

function fakeClient(routes: Record<string, unknown>): CoinGeckoClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async get<T>(path: string) {
      calls.push(path);
      if (!(path in routes)) throw new Error(`unexpected path ${path}`);
      return routes[path] as T;
    },
  };
}

const bal = (address: string, symbol: string, coinId: string | null, balance: string, price: string | null) => ({
  address,
  token_type: address === NATIVE_SOL ? 'native' : 'spl',
  symbol,
  coingecko_coin_id: coinId,
  balance,
  price_usd: price,
});
const dexTicker = (mint: string, down: number) => ({ base: mint.toUpperCase(), target: 'X', market: { identifier: 'orca', name: 'Orca' }, cost_to_move_down_usd: down });
const cexTicker = (down: number) => ({ base: 'SYM', target: 'USDT', market: { identifier: 'binance', name: 'Binance' }, cost_to_move_down_usd: down });
const multi = (address: string, coinId: string | null, reserve: string, vol: string) => ({
  attributes: { address, coingecko_coin_id: coinId, total_reserve_in_usd: reserve, volume_usd: { h24: vol } },
});

describe('collect', () => {
  const routes = {
    '/onchain/wallets/W/balances?networks=solana': {
      data: {
        attributes: {
          total_value_usd: '3500.5',
          total_holdings: 5,
          balances: [
            bal(NATIVE_SOL, 'SOL', 'solana', '10', '100'),
            bal(WSOL, 'WSOL', 'wrapped-solana', '5', '100'),
            bal(BONK, 'Bonk', 'bonk', '1000000', '0.001'),
            bal(QUOTE_MINT, 'USDC', 'usd-coin', '500', '1'),
            bal(NOID, 'NOID', null, '100', '1'),
            bal('Dust1111111111111111111111111111111111111111', 'DUST', 'dust', '1', '0.01'),
          ],
        },
      },
    },
    [`/onchain/networks/solana/tokens/multi/${WSOL},${BONK},${QUOTE_MINT},${NOID}`]: {
      data: [
        multi(WSOL, 'wrapped-solana', '1000000', '5000000'),
        multi(BONK, 'bonk', '600000', '2000000'),
        multi(QUOTE_MINT, 'usd-coin', '9', '9'),
        multi(NOID, null, '20000', '3000'),
      ],
    },
    '/coins/wrapped-solana/tickers?depth=true&page=1': { tickers: [dexTicker(WSOL, 300000), cexTicker(9e9)] },
    '/coins/bonk/tickers?depth=true&page=1': {
      tickers: [...Array.from({ length: 99 }, () => cexTicker(1)), dexTicker(BONK, 4000)],
    },
    '/coins/bonk/tickers?depth=true&page=2': { tickers: [dexTicker(BONK, 1000)] },
  };

  test('joins balances with DEX depth, volume and reserve', async () => {
    const cg = fakeClient(routes);
    const r = await collect(cg, 'W', DEFAULT_SETTINGS);
    const by = Object.fromEntries(r.inputs.map((x) => [x.symbol, x]));

    // native SOL + wSOL merged, depth from wrapped-solana's DEX tickers only
    expect(by.SOL).toMatchObject({ mint: WSOL, balance: 15, depthUsd: 300000, dailyVolumeUsd: 5000000 });
    // BONK depth summed across two ticker pages
    expect(by.Bonk).toMatchObject({ depthUsd: 5000, poolReserveUsd: 600000, dailyVolumeUsd: 2000000 });
    // no coin id: no depth lookup, reserve kept as context
    expect(by.NOID).toMatchObject({ depthUsd: null, poolReserveUsd: 20000 });
    expect(by.USDC!.depthUsd).toBeNull();
    expect(r.excluded.dust).toBe(1);
    expect(r.wallet).toEqual({ totalValueUsd: 3500.5, totalHoldings: 5 });
  });

  test('fetches tickers only for analysed holdings with a coin id, never for USDC or dust', async () => {
    const cg = fakeClient(routes);
    await collect(cg, 'W', DEFAULT_SETTINGS);
    const tickerCalls = cg.calls.filter((c) => c.includes('/tickers'));
    expect(tickerCalls.sort()).toEqual([
      '/coins/bonk/tickers?depth=true&page=1',
      '/coins/bonk/tickers?depth=true&page=2',
      '/coins/wrapped-solana/tickers?depth=true&page=1',
    ]);
  });
});
