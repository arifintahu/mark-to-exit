/**
 * Validation harness: compares the model's slippage estimate with live
 * Jupiter quotes at multiples of each token's CoinGecko-measured 2% depth.
 *
 *   pnpm validate   -> validation/runs/<time>.json + validation/results.md (pooled over all runs)
 *
 * Reads CG_API_KEY from .env. The key is only ever sent as a request header.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { solanaDexDepth, type Ticker } from '../src/engine/depth';
import { constantProductSlippage, linearDepthSlippage } from '../src/engine/slippage';

const CG_BASE = 'https://pro-api.coingecko.com/api/v3';
const JUP_ORDER = 'https://api.jup.ag/swap/v2/order'; // keyless: 0.5 req/s
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const MULTIPLES = [0.1, 0.5, 1, 2, 3]; // 3x is past the cutoff: checks the lower bound
const REF_USD = 50; // small quote that sets the "mid" price, so Jupiter's fee cancels out
const JUP_GAP_MS = 2100;
const MAX_TICKER_PAGES = 10;

interface Target {
  label: string;
  kind: 'coin' | 'rwa';
  id: string;
  mint: string;
}

// Spread across liquidity levels. Mints were resolved from /coins/{id} platforms.solana on 2 Dec.
const TARGETS: Target[] = [
  { label: 'SOL', kind: 'coin', id: 'solana', mint: 'So11111111111111111111111111111111111111112' },
  { label: 'JUP', kind: 'coin', id: 'jupiter-exchange-solana', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
  { label: 'RAY', kind: 'coin', id: 'raydium', mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R' },
  { label: 'PYTH', kind: 'coin', id: 'pyth-network', mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3' },
  { label: 'PENGU', kind: 'coin', id: 'pudgy-penguins', mint: '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv' },
  { label: 'TRUMP', kind: 'coin', id: 'official-trump', mint: '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN' },
  { label: 'BONK', kind: 'coin', id: 'bonk', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { label: 'KMNO', kind: 'coin', id: 'kamino', mint: 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS' },
  { label: 'WIF', kind: 'coin', id: 'dogwifcoin', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  { label: 'JTO', kind: 'coin', id: 'jito-governance-token', mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL' },
  { label: 'FARTCOIN', kind: 'coin', id: 'fartcoin', mint: '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump' },
  { label: 'ORCA', kind: 'coin', id: 'orca', mint: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE' },
  { label: 'POPCAT', kind: 'coin', id: 'popcat', mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr' },
  { label: 'MEW', kind: 'coin', id: 'cat-in-a-dogs-world', mint: 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5' },
  { label: 'ZEREBRO', kind: 'coin', id: 'zerebro', mint: '8x5VqbHA8D7NkD52uNuS5nnt3PwA8pLD34ymskeSo2Wn' },
  { label: 'GIGA', kind: 'coin', id: 'gigachad-2', mint: '63LfDmNb3MQ8mw9MtZ2To9bEA2M71kZUUGq5tiJxcqj9' },
  { label: 'SLERF', kind: 'coin', id: 'slerf', mint: '7BgBvyjrZX1YKz4oh9mjb8ZScatkkwb8DzFx7LoiVkM3' },
  { label: 'DRIFT', kind: 'coin', id: 'drift-protocol', mint: 'DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7' },
  { label: 'TSLAx', kind: 'rwa', id: 'tesla', mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB' },
];

const key = process.env.CG_API_KEY;
if (!key) throw new Error('CG_API_KEY is not set (expected in .env)');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function cg<T>(path: string): Promise<T> {
  const res = await fetch(CG_BASE + path, { headers: { 'x-cg-pro-api-key': key! } });
  if (!res.ok) throw new Error(`CoinGecko ${res.status} on ${path.split('?')[0]}`);
  return res.json() as Promise<T>;
}

async function allTickers(t: Target): Promise<Ticker[]> {
  const out: Ticker[] = [];
  for (let page = 1; page <= MAX_TICKER_PAGES; page++) {
    const r = await cg<{ tickers?: Ticker[] }>(`/${t.kind === 'rwa' ? 'rwas' : 'coins'}/${t.id}/tickers?depth=true&page=${page}`);
    const batch = r.tickers ?? [];
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}

interface OnchainToken {
  data: { attributes: { decimals: number; price_usd: string | null } };
}
interface PoolList {
  data: { attributes: { reserve_in_usd: string | null; volume_usd?: { h24?: string } } }[];
}

interface JupOrder {
  inAmount: string;
  outAmount: string;
  priceImpact?: number;
  feeBps?: number;
  routePlan?: { percent: number; swapInfo: { label: string } }[];
}

let lastJup = 0;
async function jupQuote(mint: string, amountAtoms: bigint): Promise<JupOrder> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const wait = lastJup + JUP_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastJup = Date.now();
    const url = `${JUP_ORDER}?inputMint=${mint}&outputMint=${USDC}&amount=${amountAtoms}`;
    const res = await fetch(url);
    if (res.status === 429) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`Jupiter ${res.status}: ${(await res.text()).slice(0, 160)}`);
    return res.json() as Promise<JupOrder>;
  }
  throw new Error('Jupiter rate limited 3 times');
}

const toAtoms = (usd: number, priceUsd: number, decimals: number) =>
  BigInt(Math.max(1, Math.round((usd / priceUsd) * 10 ** decimals)));

/** USDC out per token atom in, as a float. */
const rate = (q: JupOrder) => Number(q.outAmount) / Number(q.inAmount);

interface Row {
  token: string;
  multiple: number;
  sizeUsd: number;
  depthSum: number;
  markets: number;
  poolReserveUsd: number;
  actual: number | null; // realised slippage vs the reference quote
  jupPriceImpact: number | null; // Jupiter's own figure, as a fraction
  base: number | null; // null = unmeasurable
  worst: number | null;
  cp: number | null; // constant-product fallback on pool reserves
  routes: string;
  error?: string;
}

const rows: Row[] = [];
const skipped: { token: string; reason: string }[] = [];
const pct = (x: number | null) => (x === null ? '   n/a ' : `${(x * 100).toFixed(2).padStart(6)}%`);

// `pnpm validate --report` rebuilds results.md from saved runs without new quotes.
const reportOnly = process.argv.includes('--report');

for (const t of reportOnly ? [] : TARGETS) {
  try {
    const [tickers, token, pools] = await Promise.all([
      allTickers(t),
      cg<OnchainToken>(`/onchain/networks/solana/tokens/${t.mint}`),
      cg<PoolList>(`/onchain/networks/solana/tokens/${t.mint}/pools?page=1`),
    ]);
    const depth = solanaDexDepth(tickers, t.mint);
    const price = Number(token.data.attributes.price_usd);
    const decimals = token.data.attributes.decimals;
    const poolReserveUsd = pools.data.reduce((s, p) => s + (Number(p.attributes.reserve_in_usd) || 0), 0);
    if (!(price > 0)) {
      skipped.push({ token: t.label, reason: 'no onchain price' });
      continue;
    }
    if (depth.markets === 0) {
      skipped.push({ token: t.label, reason: `no Solana DEX ticker with depth among ${tickers.length} tickers` });
      continue;
    }
    console.log(`${t.label}: depth $${depth.sum.toFixed(0)} over ${depth.markets} markets, pools $${poolReserveUsd.toFixed(0)}`);

    const ref = await jupQuote(t.mint, toAtoms(REF_USD, price, decimals));
    const refRate = rate(ref);

    for (const m of MULTIPLES) {
      const sizeUsd = depth.sum * m;
      const est = linearDepthSlippage(sizeUsd, depth.sum);
      const row: Row = {
        token: t.label,
        multiple: m,
        sizeUsd,
        depthSum: depth.sum,
        markets: depth.markets,
        poolReserveUsd,
        actual: null,
        jupPriceImpact: null,
        base: est.kind === 'estimate' ? est.base : null,
        worst: est.kind === 'estimate' ? est.worst : null,
        cp: poolReserveUsd > 0 ? constantProductSlippage(sizeUsd, poolReserveUsd / 2) : null,
        routes: '',
      };
      try {
        const q = await jupQuote(t.mint, toAtoms(sizeUsd, price, decimals));
        row.actual = 1 - rate(q) / refRate;
        row.jupPriceImpact = typeof q.priceImpact === 'number' ? -q.priceImpact / 100 : null;
        row.routes = [...new Set((q.routePlan ?? []).map((r) => r.swapInfo.label))].join('+');
      } catch (e) {
        row.error = (e as Error).message;
      }
      rows.push(row);
      console.log(`  ${m}x $${sizeUsd.toFixed(0).padStart(9)}  actual ${pct(row.actual)}  base ${pct(row.base)}  worst ${pct(row.worst)}  cp ${pct(row.cp)}  ${row.routes}${row.error ? ' ERR ' + row.error : ''}`);
    }
  } catch (e) {
    skipped.push({ token: t.label, reason: (e as Error).message });
  }
}

// ---- save this run, then pool every saved run for the statistics -----------
mkdirSync('validation/runs', { recursive: true });
if (!reportOnly) {
  const runAt = new Date().toISOString();
  writeFileSync(`validation/runs/${runAt.replace(/[:.]/g, '-')}.json`, JSON.stringify({ runAt, refUsd: REF_USD, rows, skipped }, null, 2));
}

type SavedRun = { runAt: string; rows: Row[]; skipped: { token: string; reason: string }[] };
const runs = readdirSync('validation/runs')
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(`validation/runs/${f}`, 'utf8')) as SavedRun);
const latest = runs.at(-1);
if (!latest) throw new Error('no saved runs in validation/runs');
const pooled = runs.flatMap((r) => r.rows).filter((r) => r.actual !== null);

const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
const share = (xs: Row[], p: (r: Row) => boolean) => (xs.length ? xs.filter(p).length / xs.length : NaN);

function stats(multiple?: number) {
  const all = pooled.filter((r) => multiple === undefined || r.multiple === multiple);
  const est = all.filter((r) => r.base !== null);
  const unm = all.filter((r) => r.base === null).map((r) => r.actual!);
  const err = est.map((r) => r.base! - r.actual!); // + = conservative
  return {
    n: est.length,
    baseMedAbsPp: median(err.map(Math.abs)) * 100,
    baseBiasPp: median(err) * 100,
    baseWithin1pp: share(est, (r) => Math.abs(r.base! - r.actual!) <= 0.01),
    baseUnder: share(est, (r) => r.actual! - r.base! > 0.005),
    worstHolds: share(est, (r) => r.actual! <= r.worst!),
    worstMissMaxPp: Math.max(0, ...est.map((r) => r.actual! - r.worst!)) * 100,
    cpMedAbsPp: median(est.filter((r) => r.cp !== null).map((r) => Math.abs(r.cp! - r.actual!))) * 100,
    unmeasurable: unm.length,
    unmMin: Math.min(...unm),
    unmMedian: median(unm),
    unmMax: Math.max(...unm),
  };
}
type Stats = ReturnType<typeof stats>;

const f = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : 'n/a');
const p0 = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(0)}%` : 'n/a');
const pctf = (x: number | null) => (x === null ? '-' : `${(x * 100).toFixed(2)}%`);
const tokens = new Set(pooled.map((r) => r.token)).size;

let md = `# Validation results\n\n${runs.length} run(s), ${tokens} tokens, ${pooled.length} quotes. Latest run: ${latest.runAt}.\n\n`;
md += `Method: sell token for USDC. "Actual" = slippage of a Jupiter quote at that size vs a $${REF_USD} reference quote (Jupiter's fee cancels out). Depth = CoinGecko \`cost_to_move_down_usd\` (2% move) summed over Solana DEX markets. Base = 2% x size/depth. Worst = 2 x base. Past 2x depth the model reports "unmeasurable" and gives no number.\n\n`;
md += `| Size | n | Base: median abs error (pp) | Base: median bias (pp) | Base within 1pp | Base too optimistic by >0.5pp | Worst case holds | Largest miss of worst case (pp) | Const. product: median abs error (pp) |\n|---|---|---|---|---|---|---|---|---|\n`;
const lines: [string, Stats][] = [['all', stats()], ...MULTIPLES.filter((m) => m <= 2).map((m): [string, Stats] => [`${m}x depth`, stats(m)])];
for (const [label, s] of lines) {
  md += `| ${label} | ${s.n} | ${f(s.baseMedAbsPp)} | ${f(s.baseBiasPp)} | ${p0(s.baseWithin1pp)} | ${p0(s.baseUnder)} | ${p0(s.worstHolds)} | ${f(s.worstMissMaxPp)} | ${f(s.cpMedAbsPp)} |\n`;
}
const u = stats(3);
md += `\nPast the cutoff (3x depth): ${u.unmeasurable} quotes reported as unmeasurable. Actual slippage ranged from ${pctf(u.unmMin)} to ${pctf(u.unmMax)} (median ${pctf(u.unmMedian)}), which is why no number is given there.\n`;
md += `\n## Latest run, per quote\n\n| Token | Size | USD | Actual | Base | Worst | Const. product | Jupiter priceImpact | Route |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const r of latest.rows) {
  md += `| ${r.token} | ${r.multiple}x | ${f(r.sizeUsd, 0)} | ${r.actual === null ? r.error ?? 'n/a' : pctf(r.actual)} | ${r.base === null ? 'unmeasurable' : pctf(r.base)} | ${pctf(r.worst)} | ${pctf(r.cp)} | ${pctf(r.jupPriceImpact)} | ${r.routes} |\n`;
}
if (latest.skipped.length) md += `\n## Skipped\n\n${latest.skipped.map((s) => `- ${s.token}: ${s.reason}`).join('\n')}\n`;

writeFileSync('validation/results.md', md);
console.log('\n' + md.split('## Latest run')[0]);
console.log(latest.skipped.length ? `Skipped: ${latest.skipped.map((s) => `${s.token} (${s.reason})`).join('; ')}` : 'No tokens skipped');
