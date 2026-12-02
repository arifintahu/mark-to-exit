import { describe, expect, test } from 'vitest';
import { solanaDexDepth, type Ticker } from './depth';
import { constantProductSlippage, linearDepthSlippage } from './slippage';

const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const t = (base: string, id: string, down: number | null, extra: Partial<Ticker> = {}): Ticker => ({
  base,
  target: 'EPJF',
  market: { identifier: id, name: id },
  cost_to_move_down_usd: down,
  ...extra,
});

describe('solanaDexDepth', () => {
  test('keeps only tickers whose base is the mint, case-insensitive', () => {
    const d = solanaDexDepth(
      [t(MINT.toUpperCase(), 'meteora', 4000), t(MINT.toUpperCase(), 'orca', 4400), t('BONK', 'binance', 190000)],
      MINT,
    );
    expect(d).toEqual({ sum: 8400, max: 4400, markets: 2 });
  });

  test('skips anomalous, stale, missing and non-positive depth', () => {
    const b = MINT.toUpperCase();
    const d = solanaDexDepth(
      [t(b, 'a', 100, { is_anomaly: true }), t(b, 'b', 100, { is_stale: true }), t(b, 'c', null), t(b, 'd', 0), t(b, 'e', 50)],
      MINT,
    );
    expect(d).toEqual({ sum: 50, max: 50, markets: 1 });
  });
});

describe('linearDepthSlippage', () => {
  test('base is 2% at one depth unit and linear below; worst is twice base', () => {
    expect(linearDepthSlippage(1000, 1000)).toEqual({ kind: 'estimate', base: 0.02, worst: 0.04 });
    expect(linearDepthSlippage(500, 1000)).toEqual({ kind: 'estimate', base: 0.01, worst: 0.02 });
  });

  test('extends linearly to 2x depth', () => {
    const r = linearDepthSlippage(2000, 1000);
    expect(r.kind).toBe('estimate');
    if (r.kind === 'estimate') {
      expect(r.base).toBeCloseTo(0.04);
      expect(r.worst).toBeCloseTo(0.08);
    }
  });

  test('is unmeasurable past 2x depth, reporting the multiple and no number', () => {
    const r = linearDepthSlippage(2500, 1000);
    expect(r).toEqual({
      kind: 'unmeasurable',
      depthMultiple: 2.5,
      reason: 'position is 2.5x measured depth, beyond the validated 2x',
    });
  });

  test('zero size has zero slippage', () => {
    expect(linearDepthSlippage(0, 1000)).toEqual({ kind: 'estimate', base: 0, worst: 0 });
  });

  test('is unmeasurable with no depth', () => {
    expect(linearDepthSlippage(10, 0)).toEqual({ kind: 'unmeasurable', depthMultiple: null, reason: 'no measurable depth' });
  });
});

test('constantProductSlippage', () => {
  expect(constantProductSlippage(100, 100)).toBe(0.5);
  expect(constantProductSlippage(0, 100)).toBe(0);
  expect(constantProductSlippage(1, 0)).toBe(1);
});
