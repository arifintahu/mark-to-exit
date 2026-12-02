import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS, evaluatePortfolio, type HoldingInput } from '../engine/report';
import { verdict } from './verdict';

const h = (over: Partial<HoldingInput> & { mint: string }): HoldingInput => ({
  symbol: over.mint,
  balance: 1000,
  priceUsd: 1,
  depthUsd: null,
  poolReserveUsd: null,
  dailyVolumeUsd: null,
  ...over,
});
const run = (inputs: HoldingInput[], maxDaysToExit: number | null = 3) =>
  verdict(evaluatePortfolio(inputs, { ...DEFAULT_SETTINGS, maxDaysToExit }));

describe('verdict', () => {
  test('everything measurable: likely proceeds and the loss', () => {
    // 1000 at 0.5x depth -> base 1% -> $990
    expect(run([h({ mint: 'AAA', depthUsd: 2000, dailyVolumeUsd: 1e9 })])).toEqual([
      'If you sold everything today, you would likely get about $990.00 back, $10.00 less than the $1,000.00 it is marked at.',
    ]);
  });

  test('part too big: measurable proceeds plus the named tokens that cannot be priced', () => {
    const v = run(
      [h({ mint: 'BIG', balance: 5000, depthUsd: 100, dailyVolumeUsd: 1000 }), h({ mint: 'OK', depthUsd: 2000, dailyVolumeUsd: 1e9 })],
      3,
    );
    expect(v[0]).toBe(
      'If you sold everything today, you would likely get about $990.00 for the $1,000.00 we can measure. The other $5,000.00 (BIG) is too big for the market to absorb, so we can\'t say what selling it would fetch.',
    );
    expect(v[1]).toBe('Selling slowly, BIG would take longer than your 3-day limit.');
  });

  test('nothing measurable, and a limit that cannot be checked', () => {
    expect(run([h({ mint: 'X' }), h({ mint: 'Y', balance: 500 })])).toEqual([
      "We can't say what selling these holdings would fetch: X and Y are too big for the market to absorb, or have no market data.",
      "For X and Y we have no trading data, so we can't check the 3-day limit.",
    ]);
  });

  test('no limit set: no limit sentence', () => {
    expect(run([h({ mint: 'X' })], null)).toHaveLength(1);
  });

  test('empty wallet', () => {
    expect(run([h({ mint: 'DUST', balance: 1 })])[0]).toMatch(/nothing in this wallet worth analysing/);
  });
});
