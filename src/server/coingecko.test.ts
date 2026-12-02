import { describe, expect, test } from 'vitest';
import { CoinGeckoError, createCoinGecko, type JsonCache } from './coingecko';

function memCache(): JsonCache & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>();
  return { store, get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('createCoinGecko', () => {
  test('sends the key as a header only and caches the response', async () => {
    const calls: { url: string; key: string | null }[] = [];
    const cache = memCache();
    const cg = createCoinGecko({
      apiKey: 'secret',
      cache,
      fetch: async (url, init) => {
        calls.push({ url: String(url), key: new Headers(init?.headers).get('x-cg-pro-api-key') });
        return json({ ok: 1 });
      },
    });
    expect(await cg.get('/ping')).toEqual({ ok: 1 });
    expect(await cg.get('/ping')).toEqual({ ok: 1 });
    expect(calls).toEqual([{ url: 'https://pro-api.coingecko.com/api/v3/ping', key: 'secret' }]);
    expect(JSON.stringify([...cache.store])).not.toContain('secret');
  });

  test('retries 429 then succeeds', async () => {
    let n = 0;
    const cg = createCoinGecko({
      apiKey: 'k',
      cache: memCache(),
      sleep: async () => {},
      fetch: async () => (++n < 3 ? json({}, 429) : json({ ok: 1 })),
    });
    expect(await cg.get('/x')).toEqual({ ok: 1 });
    expect(n).toBe(3);
  });

  test('fails on a non-retryable status with an error that does not leak the key', async () => {
    const cg = createCoinGecko({ apiKey: 'secret', cache: memCache(), fetch: async () => json({}, 404) });
    const err = await cg.get('/coins/x?depth=true').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CoinGeckoError);
    expect((err as Error).message).toBe('CoinGecko request failed (404) on /coins/x');
  });

  test('never has more requests in flight than the concurrency limit', async () => {
    let inFlight = 0;
    let peak = 0;
    const cg = createCoinGecko({
      apiKey: 'k',
      cache: memCache(),
      concurrency: 2,
      fetch: async () => {
        peak = Math.max(peak, ++inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
        return json({});
      },
    });
    await Promise.all([1, 2, 3, 4, 5].map((i) => cg.get(`/p${i}`)));
    expect(peak).toBe(2);
  });
});
