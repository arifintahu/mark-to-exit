import { expect, test } from 'vitest';
import { days, pct, usd } from './format';

test('usd switches to compact at a million', () => {
  expect(usd(1234.567)).toBe('$1,234.57');
  expect(usd(41_955_647)).toBe('$41.96M');
});

test('pct keeps tiny haircuts visible', () => {
  expect(pct(0.0123)).toBe('1.23%');
  expect(pct(0.00002)).toBe('<0.01%');
  expect(pct(0)).toBe('0.00%');
});

test('days', () => {
  expect(days(0)).toBe('now');
  expect(days(0.05)).toBe('<0.1 days');
  expect(days(7.74)).toBe('7.7 days');
  expect(days(109.32)).toBe('109 days');
});
