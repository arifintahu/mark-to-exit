/**
 * Server-side CoinGecko client. The API key only ever goes into the request
 * header; it is never logged, returned or put into errors.
 */
export const CG_BASE = 'https://pro-api.coingecko.com/api/v3';

export interface JsonCache {
  get(key: string): Promise<unknown | null>;
  put(key: string, value: unknown, ttlSec: number): Promise<void>;
}

/** KV-backed cache. The Workers Cache API is unavailable on workers.dev, so KV it is. */
export function kvCache(kv: KVNamespace, prefix = 'cg:'): JsonCache {
  return {
    get: (key) => kv.get(prefix + key, 'json'),
    // KV's minimum expirationTtl is 60 s.
    put: (key, value, ttlSec) => kv.put(prefix + key, JSON.stringify(value), { expirationTtl: Math.max(60, ttlSec) }),
  };
}

export class CoinGeckoError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
  ) {
    super(`CoinGecko request failed (${status}) on ${path.split('?')[0]}`);
  }
}

export interface CoinGeckoClient {
  get<T>(path: string): Promise<T>;
}

export interface ClientOptions {
  apiKey: string;
  cache: JsonCache;
  ttlSec?: number;
  /** Requests in flight at once. The key's 500/min limit is shared with other projects. */
  concurrency?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export function createCoinGecko(o: ClientOptions): CoinGeckoClient {
  const ttl = o.ttlSec ?? 600;
  const limit = o.concurrency ?? 6;
  const doFetch = o.fetch ?? fetch;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  let active = 0;
  const waiting: (() => void)[] = [];
  const acquire = () =>
    active < limit ? (active++, Promise.resolve()) : new Promise<void>((r) => waiting.push(() => (active++, r())));
  const release = () => {
    active--;
    waiting.shift()?.();
  };

  async function fetchJson(path: string): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      const res = await doFetch(CG_BASE + path, { headers: { 'x-cg-pro-api-key': o.apiKey, accept: 'application/json' } });
      if (res.ok) return res.json();
      if (!RETRYABLE.has(res.status) || attempt >= 2) throw new CoinGeckoError(res.status, path);
      const retryAfter = Number(res.headers.get('retry-after'));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 && retryAfter <= 10 ? retryAfter * 1000 : 1000 * (attempt + 1));
    }
  }

  return {
    async get<T>(path: string): Promise<T> {
      const hit = await o.cache.get(path);
      if (hit !== null) return hit as T;
      await acquire();
      try {
        const data = await fetchJson(path);
        await o.cache.put(path, data, ttl);
        return data as T;
      } finally {
        release();
      }
    },
  };
}
