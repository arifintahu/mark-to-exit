import { useState } from 'react';
import type { Confidence, HoldingResult } from '../engine/report';
import type { StoredReport } from './api';
import { amount, days, pct, shortAddress, usd } from './format';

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

const CONFIDENCE: Record<Confidence, { label: string; cls: string; hint: string }> = {
  exact: { label: 'Exact', cls: 'c-mint', hint: 'USDC: no trade needed.' },
  validated: { label: 'Estimated', cls: 'c-mint', hint: 'From CoinGecko DEX depth, within the validated size range.' },
  unmeasurable: { label: 'Unmeasurable', cls: 'c-amber', hint: 'No number is given; see the reason.' },
};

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

function DepthGauge({ h }: { h: HoldingResult }) {
  const r = h.depthMultiple;
  // Reports stored before depthMultiple existed have no value at all.
  if (r === undefined) return <span className="sub-line">—</span>;
  if (r === null) {
    return <span className="sub-line">{h.confidence === 'exact' ? 'No trade needed' : 'No CoinGecko depth'}</span>;
  }
  const tone = r > 2 ? 'coral' : r > 1 ? 'amber' : 'mint';
  return (
    <>
      <div className="gauge" role="img" aria-label={`Position is ${ratioText(r)} its measured depth; estimates stop at 2×`}>
        <div className="track"></div>
        <div className="tick" style={{ left: '40%' }}></div>
        <div className="tick limit" style={{ left: `${LIMIT_POS}%` }}></div>
        <div className={`pos bg-${tone}`} style={{ left: `${gaugePos(r)}%` }}></div>
      </div>
      <div className="gauge-scale" aria-hidden="true">
        <span>0.01×</span>
        <span>1× 2×</span>
        <span>1000×</span>
      </div>
      <span className={`ratio c-${tone}`}>{ratioText(r)} depth</span>
    </>
  );
}

function Status({ h }: { h: HoldingResult }) {
  const c = CONFIDENCE[h.confidence];
  return (
    <>
      <span className={`badge ${c.cls}`} title={c.hint}>
        {c.label}
      </span>
      {h.breaches.length === 0 ? (
        <span className="limit c-mint">Within limit</span>
      ) : (
        h.breaches.map((b) => (
          <span key={b.rule} className={`limit ${b.status === 'exceeded' ? 'c-coral' : 'c-amber'}`}>
            {b.status === 'exceeded' ? 'Exceeds limit' : 'Cannot verify limit'}
            <span className="sub-line">{b.detail}</span>
          </span>
        ))
      )}
      {h.reason && <span className="sub-line">{h.reason}</span>}
    </>
  );
}

function ExitGap({ r }: { r: StoredReport }) {
  const t = r.result.totals;
  const mark = t.markUsd || 1;
  // Bar widths: exit (worst), the slice lost between base and worst... and the rest unmeasurable.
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
          <p className="label">Mark value</p>
          <p className="big">{usd(t.markUsd)}</p>
          <p className="sub">
            Balance × price, {r.result.holdings.length} analysed holding{r.result.holdings.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="figure">
          <p className="label">Exit estimate (base)</p>
          <p className="big mint">{measured > 0 ? usd(t.exitBaseUsd) : '—'}</p>
          <p className="sub">
            {measured > 0 ? `${usd(t.exitWorstUsd)} worst case, for the ${usd(t.estimatedMarkUsd)} that can be measured` : 'Nothing here can be measured'}
          </p>
        </div>
        <div className="figure">
          <p className="label">Unmeasurable</p>
          <p className={`big ${t.unmeasurableMarkUsd > 0 ? 'amber' : ''}`}>{usd(t.unmeasurableMarkUsd)}</p>
          <p className="sub">{t.unmeasurableMarkUsd > 0 ? `${pct(unmShare)} of mark value has no exit number` : 'Every holding has an estimate'}</p>
        </div>
      </div>
      <div>
        <div
          className="gapbar"
          role="img"
          aria-label={`Of ${usd(t.markUsd)} marked: ${usd(t.exitWorstUsd)} exits in the worst case, ${usd(t.estimatedMarkUsd - t.exitWorstUsd)} is lost to slippage, ${usd(t.unmeasurableMarkUsd)} cannot be measured`}
        >
          {exitW > 0 && <div className="exit" style={{ width: `${exitW}%` }}></div>}
          {slipW > 0 && <div className="worst" style={{ width: `${slipW}%` }}></div>}
          {t.unmeasurableMarkUsd > 0 && <div className="unm hatch"></div>}
        </div>
        <div className="legend" style={{ marginTop: 10 }}>
          <span>
            <i className="swatch bg-mint" aria-hidden="true"></i>Exit (worst case)
          </span>
          <span>
            <i className="swatch bg-amber" aria-hidden="true"></i>Lost to slippage
          </span>
          <span>
            <i className="swatch hatch" aria-hidden="true"></i>Unmeasurable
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
  const skippedParts = [
    e.overCap > 0 && `${e.overCap} beyond the largest ${s.maxHoldings} (${usd(e.overCapUsd)})`,
    e.dust > 0 && `${e.dust} under ${usd(s.dustUsd)} (${usd(e.dustUsd)})`,
    e.unpriced > 0 && `${e.unpriced} with no price`,
  ].filter(Boolean);
  return (
    <section className="kpis" aria-label="Key figures">
      <div className="card kpi">
        <p className="label">Haircut on measurable value</p>
        <p className="value">{range(hb, hw, pct)}</p>
        <p className="sub">Lost to slippage selling it all now</p>
      </div>
      <div className={`card kpi ${issues > 0 ? 'bad' : ''}`}>
        <p className="label">Limit issues</p>
        <p className="value">
          {issues} of {r.result.holdings.length}
        </p>
        <p className="sub">
          {s.maxDaysToExit === null ? 'No day limit set' : `Exit within ${s.maxDaysToExit} days at ${pct(s.participation).replace('.00', '')} of volume`}
        </p>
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
  return (
    <section aria-labelledby="holdings-h">
      <div className="holdings-head">
        <h2 id="holdings-h">Holdings</h2>
        <p>Position size against measured 2% depth (log scale)</p>
      </div>
      <div className="table-box">
        <table className="holdings">
          <thead>
            <tr>
              <th scope="col">Token</th>
              <th scope="col" className="r">Mark</th>
              <th scope="col" style={{ width: 260 }}>Size vs depth</th>
              <th scope="col" className="r">Exit (base – worst)</th>
              <th scope="col" className="r">Haircut</th>
              <th scope="col" className="r">Days to exit</th>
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
                <td className="r" data-label="Mark">{usd(h.markUsd)}</td>
                <td className="gauge-cell" data-label="Size vs depth">
                  <DepthGauge h={h} />
                </td>
                <td className="r" data-label="Exit (base – worst)">{range(h.exitBaseUsd, h.exitWorstUsd, usd)}</td>
                <td className="r" data-label="Haircut">{range(h.haircutBase, h.haircutWorst, pct)}</td>
                <td className="r" data-label="Days to exit">{h.daysToExit === null ? '—' : days(h.daysToExit)}</td>
                <td className="status-cell" data-label="Status">
                  <Status h={h} />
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
      <ExitGap r={r} />
      <KeyFigures r={r} />
      <Holdings r={r} />
      <section className="method" aria-label="Method and limits">
        <div className="card">
          <h2>Method</h2>
          <ul>
            {r.method.notes.slice(0, 3).map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2>Limits</h2>
          <ul>
            <li>Above 2× measured depth, or without CoinGecko depth, no number is given.</li>
            <li>A snapshot of the market at the time of the report; depth and volume change.</li>
            <li>Selling into USDC on Solana DEXs only; centralised exchanges are not counted.</li>
          </ul>
        </div>
      </section>
    </article>
  );
}
