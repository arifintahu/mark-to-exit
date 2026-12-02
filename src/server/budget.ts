/**
 * Strict budget for new reports, enforced by a single Durable Object.
 * Each new report costs about 10-100 CoinGecko calls on a key shared with
 * other projects (500k calls/month), so the day cap bounds monthly use.
 * Cloudflare's rate-limit binding did not enforce in production (2 Dec).
 */
export interface BudgetLimits {
  perMinute: number;
  perDay: number;
}

export const LIMITS: BudgetLimits = { perMinute: 10, perDay: 100 };

export interface BudgetState {
  /** Start of the current minute window, ms since epoch. */
  minute: number;
  minuteCount: number;
  /** Current UTC day, YYYY-MM-DD. */
  day: string;
  dayCount: number;
}

export const EMPTY_BUDGET: BudgetState = { minute: 0, minuteCount: 0, day: '', dayCount: 0 };

/** What the Durable Object returns. Flat, because RPC typing loses union narrowing. */
export interface Verdict {
  allowed: boolean;
  reason: 'minute' | 'day' | null;
  retryAfterSec: number | null;
}

export type Decision =
  | { allowed: true; state: BudgetState }
  | { allowed: false; state: BudgetState; reason: 'minute' | 'day'; retryAfterSec: number };

/** Fixed windows: per UTC minute and per UTC day. A refusal does not count. */
export function take(prev: BudgetState, now: number, limits: BudgetLimits): Decision {
  const minute = Math.floor(now / 60_000) * 60_000;
  const day = new Date(now).toISOString().slice(0, 10);
  const s: BudgetState = {
    minute,
    minuteCount: prev.minute === minute ? prev.minuteCount : 0,
    day,
    dayCount: prev.day === day ? prev.dayCount : 0,
  };

  if (s.dayCount >= limits.perDay) {
    const nextDay = Date.parse(`${day}T00:00:00Z`) + 86_400_000;
    return { allowed: false, state: prev, reason: 'day', retryAfterSec: Math.ceil((nextDay - now) / 1000) };
  }
  if (s.minuteCount >= limits.perMinute) {
    return { allowed: false, state: prev, reason: 'minute', retryAfterSec: Math.ceil((minute + 60_000 - now) / 1000) };
  }
  return { allowed: true, state: { ...s, minuteCount: s.minuteCount + 1, dayCount: s.dayCount + 1 } };
}
