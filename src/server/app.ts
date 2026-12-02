import { evaluatePortfolio } from '../engine/report';
import { METHOD_NOTES, isReportId, newReportId, parseReportRequest, type StoredReport } from './api';
import type { Verdict } from './budget';
import { CoinGeckoError, createCoinGecko, storeCache } from './coingecko';
import { collect } from './collect';

/** Key-value storage with expiry (SQLite on the VPS). */
export interface Store {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, ttlSec: number): Promise<void>;
}

export interface Deps {
  apiKey: string;
  store: Store;
  /** Takes one unit of the global new-report budget. */
  takeBudget(): Promise<Verdict>;
  fetch?: typeof fetch;
}

const REPORT_TTL_SEC = 90 * 24 * 3600;
/** Slightly under the 10-minute CoinGecko cache, so a "recent" address really is served from cache. */
const RECENT_TTL_SEC = 9 * 60;
const err = (status: number, error: string, headers?: HeadersInit) => Response.json({ error }, { status, headers });

async function createReport(request: Request, d: Deps): Promise<Response> {
  const body = await request.json().catch(() => undefined);
  const parsed = parseReportRequest(body);
  if (!parsed.ok) return err(400, parsed.error);
  const { address, settings } = parsed.value;

  // A wallet reported in the last few minutes is served from cache, so it does
  // not spend the CoinGecko budget. Anything else takes one unit.
  const recentKey = `recent:${address}`;
  if ((await d.store.get(recentKey)) === null) {
    const v = await d.takeBudget();
    if (!v.allowed) {
      const when = v.reason === 'day' ? 'today; try again tomorrow (UTC)' : 'this minute; try again shortly';
      return err(429, `the shared data budget for new reports is used up ${when}`, { 'retry-after': String(v.retryAfterSec) });
    }
  }

  const cg = createCoinGecko({ apiKey: d.apiKey, cache: storeCache(d.store), fetch: d.fetch });
  try {
    const c = await collect(cg, address, settings);
    const report: StoredReport = {
      id: newReportId(),
      createdAt: new Date().toISOString(),
      address,
      wallet: c.wallet,
      result: evaluatePortfolio(c.inputs, settings, c.excluded),
      method: { version: 1, notes: METHOD_NOTES },
    };
    await d.store.put(`report:${report.id}`, JSON.stringify(report), REPORT_TTL_SEC);
    await d.store.put(recentKey, '1', RECENT_TTL_SEC);
    return Response.json(report, { status: 201 });
  } catch (e) {
    if (e instanceof CoinGeckoError) return err(502, 'market data is unavailable right now; try again shortly');
    throw e;
  }
}

async function getReport(id: string, d: Deps): Promise<Response> {
  if (!isReportId(id)) return err(404, 'report not found');
  const report = await d.store.get(`report:${id}`);
  if (report === null) return err(404, 'report not found');
  return new Response(report, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
}

/** Handles /api/* requests. Returns null for any other path, so the caller can serve static files. */
export async function handleApi(request: Request, d: Deps): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith('/api/')) return null;
  if (pathname === '/api/report') return request.method === 'POST' ? createReport(request, d) : err(405, 'use POST');
  const m = /^\/api\/report\/([^/]+)$/.exec(pathname);
  if (m) return request.method === 'GET' ? getReport(m[1]!, d) : err(405, 'use GET');
  return err(404, 'not found');
}
