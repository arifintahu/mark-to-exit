import { describe, expect, test } from 'vitest';
import { EMPTY_BUDGET, take, type BudgetLimits } from './budget';

const L: BudgetLimits = { perMinute: 2, perDay: 3 };
const T0 = Date.UTC(2026, 11, 2, 10, 0, 5); // 10:00:05 UTC

describe('take', () => {
  test('allows up to the per-minute limit, then refuses with time to the next minute', () => {
    let s = EMPTY_BUDGET;
    for (let i = 0; i < 2; i++) {
      const r = take(s, T0, L);
      expect(r.allowed).toBe(true);
      s = r.state;
    }
    const r = take(s, T0 + 10_000, L);
    expect(r).toMatchObject({ allowed: false, reason: 'minute', retryAfterSec: 45 });
    expect(r.state).toEqual(s); // a refusal does not count
  });

  test('a new minute resets the minute count but not the day count', () => {
    let s = take(take(EMPTY_BUDGET, T0, L).state, T0, L).state;
    const r = take(s, T0 + 60_000, L);
    expect(r.allowed).toBe(true);
    s = r.state;
    expect(s).toMatchObject({ minuteCount: 1, dayCount: 3 });
  });

  test('refuses once the day limit is used, until the next UTC day', () => {
    let s = EMPTY_BUDGET;
    for (const t of [T0, T0 + 60_000, T0 + 120_000]) s = take(s, t, L).state;
    const r = take(s, T0 + 180_000, L);
    // retry after = time to 00:00 UTC
    expect(r).toMatchObject({ allowed: false, reason: 'day', retryAfterSec: 14 * 3600 - 3 * 60 - 5 });
    const next = take(s, Date.UTC(2026, 11, 3, 0, 0, 1), L);
    expect(next.allowed).toBe(true);
    expect(next.state).toMatchObject({ day: '2026-12-03', dayCount: 1 });
  });
});
