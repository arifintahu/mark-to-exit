import { evaluatePortfolio } from '../engine/report';
import { METHOD_NOTES, isReportId, newReportId, parseReportRequest, type StoredReport } from './api';
import type { ReportBudget } from './budget-do';
import { CoinGeckoError, createCoinGecko, kvCache } from './coingecko';
import { collect } from './collect';

export { ReportBudget } from './budget-do';

export interface Env {
  CG_API_KEY: string;
  KV: KVNamespace;
  ASSETS: Fetcher;
  REPORT_BUDGET: DurableObjectNamespace<ReportBudget>;
}

const REPORT_TTL_SEC = 90 * 24 * 3600;
/** Slightly under the 10-minute CoinGecko cache, so a "recent" address really is served from cache. */
const RECENT_TTL_SEC = 9 * 60;
const err = (status: number, error: string, headers?: HeadersInit) => Response.json({ error }, { status, headers });

async function createReport(request: Request, env: Env): Promise<Response> {
  const body = await request.json().catch(() => undefined);
  const parsed = parseReportRequest(body);
  if (!parsed.ok) return err(400, parsed.error);
  const { address, settings } = parsed.value;

  // A wallet reported in the last few minutes is served from cache, so it does
  // not spend the CoinGecko budget. Anything else takes one unit.
  const recentKey = `recent:${address}`;
  if ((await env.KV.get(recentKey)) === null) {
    const d = await env.REPORT_BUDGET.get(env.REPORT_BUDGET.idFromName('global')).take();
    if (!d.allowed) {
      const when = d.reason === 'day' ? 'today; try again tomorrow (UTC)' : 'this minute; try again shortly';
      return err(429, `the shared data budget for new reports is used up ${when}`, { 'retry-after': String(d.retryAfterSec) });
    }
  }

  const cg = createCoinGecko({ apiKey: env.CG_API_KEY, cache: kvCache(env.KV) });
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
    await env.KV.put(`report:${report.id}`, JSON.stringify(report), { expirationTtl: REPORT_TTL_SEC });
    await env.KV.put(recentKey, '1', { expirationTtl: RECENT_TTL_SEC });
    return Response.json(report, { status: 201 });
  } catch (e) {
    if (e instanceof CoinGeckoError) return err(502, 'market data is unavailable right now; try again shortly');
    throw e;
  }
}

async function getReport(id: string, env: Env): Promise<Response> {
  if (!isReportId(id)) return err(404, 'report not found');
  const report = await env.KV.get(`report:${id}`, 'text');
  if (report === null) return err(404, 'report not found');
  return new Response(report, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/report') {
      return request.method === 'POST' ? createReport(request, env) : err(405, 'use POST');
    }
    const m = /^\/api\/report\/([^/]+)$/.exec(pathname);
    if (m) return request.method === 'GET' ? getReport(m[1]!, env) : err(405, 'use GET');
    if (pathname.startsWith('/api/')) return err(404, 'not found');
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
