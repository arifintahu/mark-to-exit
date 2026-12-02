import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS, evaluatePortfolio, type HoldingInput } from './report';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const h = (over: Partial<HoldingInput> & { mint: string }): HoldingInput => ({
  symbol: over.mint.slice(0, 4),
  balance: 1000,
  priceUsd: 1,
  depthUsd: null,
  poolReserveUsd: null,
  dailyVolumeUsd: null,
  ...over,
});

describe('selection', () => {
  test('drops dust, keeps the top N by value and reports what was left out', () => {
    const r = evaluatePortfolio(
      [
        h({ mint: 'A', balance: 500 }),
        h({ mint: 'B', balance: 300 }),
        h({ mint: 'C', balance: 200 }),
        h({ mint: 'DUST', balance: 0.5 }),
        h({ mint: 'NOPRICE', priceUsd: null }),
      ],
      { ...DEFAULT_SETTINGS, maxHoldings: 2, dustUsd: 1 },
    );
    expect(r.holdings.map((x) => x.mint)).toEqual(['A', 'B']);
    expect(r.excluded).toEqual({ dust: 1, dustUsd: 0.5, overCap: 1, overCapUsd: 200, unpriced: 1 });
  });
});

test('exclusions made before evaluation are added to the report', () => {
  const before = { dust: 3, dustUsd: 2, overCap: 4, overCapUsd: 50, unpriced: 1 };
  const r = evaluatePortfolio([h({ mint: 'A' }), h({ mint: 'D', balance: 0.1 })], DEFAULT_SETTINGS, before);
  expect(r.excluded).toEqual({ dust: 4, dustUsd: 2.1, overCap: 4, overCapUsd: 50, unpriced: 1 });
});

describe('holding evaluation', () => {
  test('quote asset (USDC) exits at mark with no slippage', () => {
    const [x] = evaluatePortfolio([h({ mint: USDC })], DEFAULT_SETTINGS).holdings;
    expect(x).toMatchObject({ markUsd: 1000, confidence: 'exact', exitBaseUsd: 1000, exitWorstUsd: 1000 });
  });

  test('CoinGecko depth gives a validated base/worst band', () => {
    // size 1000 = 0.5x depth 2000 -> base 1%, worst 2%
    const [x] = evaluatePortfolio([h({ mint: 'T', depthUsd: 2000 })], DEFAULT_SETTINGS).holdings;
    expect(x!.confidence).toBe('validated');
    expect(x!.depthMultiple).toBeCloseTo(0.5);
    expect(x!.haircutBase).toBeCloseTo(0.01);
    expect(x!.haircutWorst).toBeCloseTo(0.02);
    expect(x!.exitBaseUsd).toBeCloseTo(990);
    expect(x!.exitWorstUsd).toBeCloseTo(980);
  });

  test('position past 2x depth is unmeasurable with no exit number', () => {
    const [x] = evaluatePortfolio([h({ mint: 'T', depthUsd: 400 })], DEFAULT_SETTINGS).holdings;
    expect(x).toMatchObject({ confidence: 'unmeasurable', exitBaseUsd: null, exitWorstUsd: null, haircutBase: null });
    expect(x!.reason).toBe('position is 2.5x measured depth, beyond the validated 2x');
  });

  test('without CoinGecko depth, pool reserves are context only and the holding is unmeasurable', () => {
    const [x] = evaluatePortfolio([h({ mint: 'T', poolReserveUsd: 18000 })], DEFAULT_SETTINGS).holdings;
    expect(x).toMatchObject({
      confidence: 'unmeasurable',
      haircutBase: null,
      exitWorstUsd: null,
      poolReserveUsd: 18000,
      reason: 'no CoinGecko depth for this token; pool reserves alone do not predict exit slippage reliably',
    });
  });

  test('no depth and no pools is unmeasurable', () => {
    const [x] = evaluatePortfolio([h({ mint: 'T' })], DEFAULT_SETTINGS).holdings;
    expect(x).toMatchObject({ confidence: 'unmeasurable', reason: 'no measurable depth on Solana DEXs' });
  });
});

describe('days to exit and limits', () => {
  test('days = mark / (participation x daily volume)', () => {
    const [x] = evaluatePortfolio(
      [h({ mint: 'T', depthUsd: 5000, dailyVolumeUsd: 2000 })],
      { ...DEFAULT_SETTINGS, participation: 0.1 },
    ).holdings;
    expect(x!.daysToExit).toBeCloseTo(5);
  });

  test('flags positions over the day limit', () => {
    const [x] = evaluatePortfolio(
      [h({ mint: 'T', depthUsd: 5000, dailyVolumeUsd: 2000 })],
      { ...DEFAULT_SETTINGS, maxDaysToExit: 3 },
    ).holdings;
    expect(x!.breaches).toEqual([{ rule: 'maxDaysToExit', status: 'exceeded', detail: '5.0 days > 3 day limit' }]);
  });

  test('a limit that cannot be checked is flagged, not passed', () => {
    const [x] = evaluatePortfolio([h({ mint: 'T', depthUsd: 5000 })], { ...DEFAULT_SETTINGS, maxDaysToExit: 3 }).holdings;
    expect(x!.daysToExit).toBeNull();
    expect(x!.breaches).toEqual([{ rule: 'maxDaysToExit', status: 'unverifiable', detail: 'no Solana DEX volume data' }]);
  });

  test('no limit set means no breaches', () => {
    const [x] = evaluatePortfolio([h({ mint: 'T', depthUsd: 5000, dailyVolumeUsd: 1 })], { ...DEFAULT_SETTINGS, maxDaysToExit: null }).holdings;
    expect(x!.breaches).toEqual([]);
  });

  test('USDC needs no days to exit and never breaches', () => {
    const [x] = evaluatePortfolio([h({ mint: USDC })], { ...DEFAULT_SETTINGS, maxDaysToExit: 3 }).holdings;
    expect(x).toMatchObject({ daysToExit: 0, breaches: [] });
  });
});

describe('totals', () => {
  test('exit totals cover only estimable holdings; unmeasurable value is reported apart', () => {
    const r = evaluatePortfolio(
      [
        h({ mint: USDC, balance: 500 }),
        h({ mint: 'OK', depthUsd: 2000 }), // 1000 mark, base 990, worst 980
        h({ mint: 'BIG', balance: 900, depthUsd: 100 }), // unmeasurable
      ],
      { ...DEFAULT_SETTINGS, maxDaysToExit: null },
    );
    expect(r.totals.markUsd).toBeCloseTo(2400);
    expect(r.totals.estimatedMarkUsd).toBeCloseTo(1500);
    expect(r.totals.exitBaseUsd).toBeCloseTo(1490);
    expect(r.totals.exitWorstUsd).toBeCloseTo(1480);
    expect(r.totals.unmeasurableMarkUsd).toBeCloseTo(900);
    expect(r.totals.breaches).toBe(0);
  });
});
