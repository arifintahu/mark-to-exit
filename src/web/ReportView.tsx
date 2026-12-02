import { useState } from 'react';
import type { HoldingResult } from '../engine/report';
import type { StoredReport } from './api';
import { amount, days, pct, shortAddress, usd } from './format';
import { Tip } from './Tip';
import { verdict } from './verdict';

const CG_LINK = 'https://www.coingecko.com/en/api/?utm_source=mark-to-exit&utm_medium=referral';

export function Attribution() {
  return (
    <p className="attribution">
      Data by{' '}
      <a href={CG_LINK} target="_blank" rel="noopener noreferrer">
        Coingecko API
      </a>
    </p>
  );
}

function range(a: number | null, b: number | null, f: (n: number) => string) {
  if (a === null || b === null) return '—';
  return f(a) === f(b) ? f(a) : `${f(a)} – ${f(b)}`;
}

/** Log scale 0.01x … 1000x across the track: 1x sits at 40%, the 2x limit at ~46%. */
const gaugePos = (r: number) => Math.max(1, Math.min(99, ((Math.log10(r) + 2) / 5) * 100));
const LIMIT_POS = gaugePos(2);

function ratioText(r: number) {
  if (r < 0.01) return '<0.01×';
  if (r < 10) return `${r.toFixed(2).replace(/\.?0+$/, '')}×`;
  return `${Math.round(r).toLocaleString('en-US')}×`;
}

/** Plain-language status for a holding (the engine's labels are kept for the API). */
function statusOf(h: HoldingResult): { label: string; cls: string; why: string | null } {
  if (h.confidence === 'exact') return { label: 'No sale needed', cls: 'c-mint', why: 'Already in USDC, a dollar stablecoin.' };
  if (h.confidence === 'validated') return { label: 'Estimated', cls: 'c-mint', why: null };
  const r = h.depthMultiple;
  if (r !== undefined && r !== null && r > 2) {
    return {
      label: 'Too big to estimate',
      cls: 'c-amber',
      why: `About ${ratioText(r)} what the market can absorb before the price drops 2%. We only estimate up to 2×.`,
    };
  }
  return { label: 'Can’t estimate', cls: 'c-amber', why: h.reason?.startsWith('position') ? h.reason : 'CoinGecko has no market-depth data for this token, so we don’t guess.' };
}

function DepthGauge({ h }: { h: HoldingResult }) {
  const r = h.depthMultiple;
  // Reports stored before depthMultiple existed have no value at all.
  if (r === undefined) return <span className="sub-line">—</span>;
  if (r === null) {
    return <span className="sub-line">{h.confidence === 'exact' ? 'No sale needed' : 'No market-depth data'}</span>;
  }
  const tone = r > 2 ? 'coral' : r > 1 ? 'amber' : 'mint';
  return (
    <>
      <div className="gauge" role="img" aria-label={`Holding is ${ratioText(r)} what the market can absorb; estimates stop at 2×`}>
        <div className="track"></div>
        <div className="tick" style={{ left: '40%' }}></div>
        <div className="tick limit" style={{ left: `${LIMIT_POS}%` }}></div>
        <div className={`pos bg-${tone}`} style={{ left: `${gaugePos(r)}%` }}></div>
      </div>
      <div className="gauge-scale" aria-hidden="true">
        <span>small</span>
        <span>1× 2×</span>
        <span>huge</span>
      </div>
      <span className={`ratio c-${tone}`}>{ratioText(r)} market depth</span>
    </>
  );
}

function Status({ h, limit }: { h: HoldingResult; limit: number | null }) {
  const s = statusOf(h);
  return (
    <>
      <span className={`badge ${s.cls}`}>{s.label}</span>
      {h.breaches.length === 0 ? (
        limit !== null && <span className="limit c-mint">Within your limit</span>
      ) : (
        h.breaches.map((b) => (
          <span key={b.rule} className={`limit ${b.status === 'exceeded' ? 'c-coral' : 'c-amber'}`}>
            {b.status === 'exceeded' ? 'Over your limit' : 'Can’t check the limit'}
            <span className="sub-line">
              {b.status === 'exceeded' && h.daysToExit !== null ? `About ${days(h.daysToExit)} vs your ${limit}-day limit` : 'No trading data for this token'}
            </span>
          </span>
        ))
      )}
      {s.why && <span className="sub-line">{s.why}</span>}
    </>
  );
}

function Verdict({ r }: { r: StoredReport }) {
  const lines = verdict(r.result);
  return (
    <section className="verdict" aria-labelledby="verdict-h">
      <h2 id="verdict-h">In plain words</h2>
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </section>
  );
}

function ExitGap({ r }: { r: StoredReport }) {
  const t = r.result.totals;
  const mark = t.markUsd || 1;
  // Bar widths: proceeds (worst case), the slice lost to price impact, and the rest too big to estimate.
  // A non-zero share is drawn at least 0.6% wide so it stays visible.
  const vis = (x: number) => (x > 0 ? Math.max(0.6, (x / mark) * 100) : 0);
  const exitW = vis(t.exitWorstUsd);
  const slipW = t.estimatedMarkUsd > 0 ? vis(t.estimatedMarkUsd - t.exitWorstUsd) : 0;
  const unmShare = t.unmeasurableMarkUsd / mark;
  const measured = t.markUsd - t.unmeasurableMarkUsd;
  return (
    <section className="card gap-card" aria-labelledby="gap-h">
      <h2 id="gap-h">The exit gap</h2>
      <div className="figures">
        <div className="figure">
          <p className="label">
            Marked at
            <Tip term="marked at">What the holdings are worth on paper: how many tokens you hold × today’s price. Wallet apps show this number.</Tip>
          </p>
          <p className="big">{usd(t.markUsd)}</p>
          <p className="sub">
            {r.result.holdings.length} holding{r.result.holdings.length === 1 ? '' : 's'} analysed
          </p>
        </div>
        <div className="figure">
          <p className="label">
            Likely sale proceeds
            <Tip term="likely sale proceeds">
              The dollars you would get by selling into USDC (a dollar stablecoin) now. Big sales push the price down as you sell, so you get less than the paper value.
            </Tip>
          </p>
          <p className="big mint">{measured > 0 ? usd(t.exitBaseUsd) : '—'}</p>
          <p className="sub">
            {measured > 0 ? `${usd(t.exitWorstUsd)} in a worst case, for the ${usd(t.estimatedMarkUsd)} we can measure` : 'Nothing here can be estimated'}
          </p>
        </div>
        <div className="figure">
          <p className="label">
            Too big to estimate
            <Tip term="too big to estimate">
              Holdings so large compared with what the market trades, or so thinly traded, that any number would be a guess. We show them instead of hiding them.
            </Tip>
          </p>
          <p className={`big ${t.unmeasurableMarkUsd > 0 ? 'amber' : ''}`}>{usd(t.unmeasurableMarkUsd)}</p>
          <p className="sub">{t.unmeasurableMarkUsd > 0 ? `${pct(unmShare)} of the paper value` : 'Every holding has an estimate'}</p>
        </div>
      </div>
      <div>
        <div
          className="gapbar"
          role="img"
          aria-label={`Of ${usd(t.markUsd)} on paper: ${usd(t.exitWorstUsd)} comes back in a worst case, ${usd(t.estimatedMarkUsd - t.exitWorstUsd)} is lost to price impact, ${usd(t.unmeasurableMarkUsd)} is too big to estimate`}
        >
          {exitW > 0 && <div className="exit" style={{ width: `${exitW}%` }}></div>}
          {slipW > 0 && <div className="worst" style={{ width: `${slipW}%` }}></div>}
          {t.unmeasurableMarkUsd > 0 && <div className="unm hatch"></div>}
        </div>
        <div className="legend" style={{ marginTop: 10 }}>
          <span>
            <i className="swatch bg-mint" aria-hidden="true"></i>You get back (worst case)
          </span>
          <span>
            <i className="swatch bg-amber" aria-hidden="true"></i>Lost to price impact
          </span>
          <span>
            <i className="swatch hatch" aria-hidden="true"></i>Too big to estimate
          </span>
        </div>
      </div>
      <Attribution />
    </section>
  );
}

function KeyFigures({ r }: { r: StoredReport }) {
  const t = r.result.totals;
  const s = r.result.settings;
  const e = r.result.excluded;
  const hb = t.estimatedMarkUsd > 0 ? 1 - t.exitBaseUsd / t.estimatedMarkUsd : null;
  const hw = t.estimatedMarkUsd > 0 ? 1 - t.exitWorstUsd / t.estimatedMarkUsd : null;
  const issues = r.result.holdings.filter((h) => h.breaches.length > 0).length;
  const skipped = e.dust + e.overCap + e.unpriced;
  const share = pct(s.participation).replace('.00', '');
  const skippedParts = [
    e.overCap > 0 && `${e.overCap} beyond the largest ${s.maxHoldings} (${usd(e.overCapUsd)})`,
    e.dust > 0 && `${e.dust} worth under ${usd(s.dustUsd)} each (${usd(e.dustUsd)})`,
    e.unpriced > 0 && `${e.unpriced} with no known price`,
  ].filter(Boolean);
  return (
    <section className="kpis" aria-label="Key figures">
      <div className="card kpi">
        <p className="label">
          Price impact
          <Tip term="price impact">
            Also called slippage. Selling a lot at once uses up the buyers at the current price, so each next part sells a bit cheaper. This is the share of value lost that way, likely – worst case.
          </Tip>
        </p>
        <p className="value">{range(hb, hw, pct)}</p>
        <p className="sub">Lost by selling everything we can measure at once</p>
      </div>
      <div className={`card kpi ${issues > 0 ? 'bad' : ''}`}>
        <p className="label">
          Slow to sell
          <Tip term="slow to sell">
            Selling slowly avoids moving the price. We assume you sell at most {share} of what the token trades in a day, and flag holdings that would take longer than your limit.
          </Tip>
        </p>
        <p className="value">
          {issues} of {r.result.holdings.length}
        </p>
        <p className="sub">{s.maxDaysToExit === null ? 'No day limit set' : `Take over ${s.maxDaysToExit} days to sell slowly, or can’t be checked`}</p>
      </div>
      <div className="card kpi">
        <p className="label">Not analysed</p>
        <p className="value">
          {skipped} holding{skipped === 1 ? '' : 's'}
        </p>
        <p className="sub">{skippedParts.length ? skippedParts.join(', ') : 'Every holding was analysed'}</p>
      </div>
    </section>
  );
}

function Holdings({ r }: { r: StoredReport }) {
  const s = r.result.settings;
  const share = pct(s.participation).replace('.00', '');
  return (
    <section aria-labelledby="holdings-h">
      <div className="holdings-head">
        <h2 id="holdings-h">Holdings</h2>
        <p>The dot shows each holding’s size against what the market can absorb. Past the yellow line, it is too big to estimate.</p>
      </div>
      <div className="table-box">
        <table className="holdings">
          <thead>
            <tr>
              <th scope="col">Token</th>
              <th scope="col" className="r">Marked at</th>
              <th scope="col" style={{ width: 200 }}>
                Size vs market depth
                <Tip term="market depth">
                  How many dollars of selling the token’s trading pools can take before the price drops 2%, from CoinGecko. 1× means your holding equals that amount; past 2× we stop estimating.
                </Tip>
              </th>
              <th scope="col" className="r">
                Sale proceeds
                <span className="sub-line">likely – worst</span>
              </th>
              <th scope="col" className="r">Price impact</th>
              <th scope="col" className="r">
                Days to sell slowly
                <Tip term="days to sell slowly">Days needed if you sell only {share} of what the token trades each day, so the price barely moves.</Tip>
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {r.result.holdings.map((h) => (
              <tr key={h.mint}>
                <th scope="row">
                  <span className="sym">{h.symbol}</span>
                  <span className="sub-line mono" title={h.mint}>
                    {amount(h.balance)} · {shortAddress(h.mint)}
                  </span>
                </th>
                <td className="r" data-label="Marked at">{usd(h.markUsd)}</td>
                <td className="gauge-cell" data-label="Size vs market depth">
                  <DepthGauge h={h} />
                </td>
                <td className="r" data-label="Sale proceeds (likely – worst)">{range(h.exitBaseUsd, h.exitWorstUsd, usd)}</td>
                <td className="r" data-label="Price impact">{range(h.haircutBase, h.haircutWorst, pct)}</td>
                <td className="r" data-label="Days to sell slowly">{h.daysToExit === null ? '—' : days(h.daysToExit)}</td>
                <td className="status-cell" data-label="Status">
                  <Status h={h} limit={s.maxDaysToExit} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Attribution />
    </section>
  );
}

function ShareLink({ id }: { id: string }) {
  const url = `${location.origin}/r/${id}`;
  const [copied, setCopied] = useState(false);
  return (
    <div className="share">
      <label htmlFor="share-url">Share link</label>
      <input id="share-url" readOnly value={url} onFocus={(e) => e.target.select()} />
      <button type="button" className="btn primary" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}>
        {copied ? 'Copied' : 'Copy'}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Link copied' : ''}
      </span>
    </div>
  );
}

export function ReportView({ r, title }: { r: StoredReport; title?: string }) {
  const when = new Date(r.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  return (
    <article className="report">
      <header className="report-head">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <p className="eyebrow">Exit report</p>
          <h1>{title ?? shortAddress(r.address)}</h1>
          <p className="addr-line">
            {r.address} · {r.wallet.totalHoldings} holdings · {when} UTC
          </p>
        </div>
        <ShareLink id={r.id} />
      </header>
      <Verdict r={r} />
      <ExitGap r={r} />
      <KeyFigures r={r} />
      <Holdings r={r} />
      <section className="method" aria-label="Method and limits">
        <div className="card">
          <h2>How we estimate</h2>
          <ul>
            {r.method.notes.slice(0, 3).map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2>What this can’t tell you</h2>
          <ul>
            <li>Holdings above 2× market depth, or without CoinGecko depth data, get no number.</li>
            <li>It is a snapshot: prices, depth and trading volume change all the time.</li>
            <li>It counts selling into USDC on Solana exchanges (DEXs) only, not on centralised exchanges like Binance.</li>
          </ul>
        </div>
      </section>
    </article>
  );
}
