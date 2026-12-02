import { describe, expect, test } from 'vitest';
import { handleApi, type Deps, type Store } from './app';
import type { Verdict } from './budget';

const ADDR = 'FVhQ3QHvXudWSdGix2sdcG47YmrmUxRhf3KCBmiKfekf';

function deps(over: Partial<Deps> = {}): Deps & { budgetCalls: number } {
  const m = new Map<string, string>();
  const store: Store = { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v) };
  const d = {
    apiKey: 'k',
    store,
    budgetCalls: 0,
    async takeBudget(): Promise<Verdict> {
      d.budgetCalls++;
      return { allowed: false, reason: 'minute', retryAfterSec: 30 };
    },
    fetch: async () => {
      throw new Error('no network in tests');
    },
    ...over,
  };
  return d;
}

const post = (body: unknown) =>
  new Request('http://x/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('handleApi', () => {
  test('returns null for non-API paths so the caller serves static files', async () => {
    expect(await handleApi(new Request('http://x/r/abc'), deps())).toBeNull();
  });

  test('invalid input is 400 and never spends budget', async () => {
    const d = deps();
    const r = (await handleApi(post({ address: 'nope' }), d))!;
    expect(r.status).toBe(400);
    expect(d.budgetCalls).toBe(0);
  });

  test('a refused budget is 429 with Retry-After', async () => {
    const r = (await handleApi(post({ address: ADDR }), deps()))!;
    expect(r.status).toBe(429);
    expect(r.headers.get('retry-after')).toBe('30');
  });

  test('a recently reported wallet skips the budget', async () => {
    const d = deps();
    await d.store.put(`recent:${ADDR}`, '1', 60);
    // Budget is not consulted; the request goes on to fetch data (which fails here).
    const r = await handleApi(post({ address: ADDR }), d).catch((e: Error) => e);
    expect(d.budgetCalls).toBe(0);
    expect(r).toBeInstanceOf(Error);
  });

  test('stored reports are served; unknown ids and methods are refused', async () => {
    const d = deps();
    await d.store.put('report:abcdefABCDEF', '{"id":"abcdefABCDEF"}', 60);
    expect((await handleApi(new Request('http://x/api/report/abcdefABCDEF'), d))!.status).toBe(200);
    expect((await handleApi(new Request('http://x/api/report/zzzzzzzzzzzz'), d))!.status).toBe(404);
    expect((await handleApi(new Request('http://x/api/report'), d))!.status).toBe(405);
    expect((await handleApi(new Request('http://x/api/other'), d))!.status).toBe(404);
  });
});
