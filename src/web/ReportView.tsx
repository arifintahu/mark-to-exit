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

const CONFIDENCE: Record<Confidence, { label: string; hint: string }> = {
  exact: { label: 'Exact', hint: 'USDC: no trade needed.' },
  validated: { label: 'Estimated', hint: 'From CoinGecko DEX depth, within the validated size range.' },
  unmeasurable: { label: 'Unmeasurable', hint: 'No number is given; see the reason.' },
};

function Badge({ c }: { c: Confidence }) {
  return (
    <span className={`badge ${c}`} title={CONFIDENCE[c].hint}>
      {CONFIDENCE[c].label}
    </span>
  );
}

function LimitCell({ h }: { h: HoldingResult }) {
  if (h.breaches.length === 0) return <span className="ok">Within limit</span>;
  return (
    <>
      {h.breaches.map((b) => (
        <span key={b.rule} className={b.status === 'exceeded' ? 'bad' : 'warn'} title={b.detail}>
          {b.status === 'exceeded' ? 'Exceeds limit' : 'Cannot verify'}
          <span className="sub">{b.detail}</span>
        </span>
      ))}
    </>
  );
}

function range(a: number | null, b: number | null, f: (n: number) => string) {
  if (a === null || b === null) return '—';
  return a === b ? f(a) : `${f(a)} – ${f(b)}`;
}

function Totals({ r }: { r: StoredReport }) {
  const t = r.result.totals;
  const haircutBase = t.estimatedMarkUsd > 0 ? 1 - t.exitBaseUsd / t.estimatedMarkUsd : 0;
  const haircutWorst = t.estimatedMarkUsd > 0 ? 1 - t.exitWorstUsd / t.estimatedMarkUsd : 0;
  const unmShare = t.markUsd > 0 ? t.unmeasurableMarkUsd / t.markUsd : 0;
  return (
    <section aria-labelledby="totals-h">
      <h2 id="totals-h">Summary</h2>
      <dl className="kpis">
        <div className="kpi">
          <dt>Mark value</dt>
          <dd>{usd(t.markUsd)}</dd>
          <p className="help">Balance × price, analysed holdings</p>
        </div>
        <div className="kpi">
          <dt>Estimated exit value</dt>
          <dd>{range(t.exitBaseUsd, t.exitWorstUsd, usd)}</dd>
          <p className="help">
            Base – worst case, for the {usd(t.estimatedMarkUsd)} that can be measured
          </p>
        </div>
        <div className="kpi">
          <dt>Haircut</dt>
          <dd>{range(haircutBase, haircutWorst, pct)}</dd>
          <p className="help">Lost to slippage on a full sale now</p>
        </div>
        <div className={`kpi ${t.unmeasurableMarkUsd > 0 ? 'flag-warn' : ''}`}>
          <dt>Unmeasurable</dt>
          <dd>{usd(t.unmeasurableMarkUsd)}</dd>
          <p className="help">{pct(unmShare)} of mark value has no exit estimate</p>
        </div>
        <div className={`kpi ${t.breaches > 0 ? 'flag-bad' : ''}`}>
          <dt>Limit issues</dt>
          <dd>{t.breaches}</dd>
          <p className="help">
            {r.result.settings.maxDaysToExit === null ? 'No day limit set' : `Limit: ${r.result.settings.maxDaysToExit} days to exit`}
          </p>
        </div>
      </dl>
      <Attribution />
    </section>
  );
}

function HoldingsTable({ r }: { r: StoredReport }) {
  const s = r.result.settings;
  return (
    <section aria-labelledby="holdings-h">
      <h2 id="holdings-h">Holdings</h2>
      <p className="help">
        Days to exit assume you sell {pct(s.participation).replace('.00', '')} of each token&apos;s 24h Solana DEX volume per day.
      </p>
      <div className="table-wrap">
        <table className="holdings">
          <thead>
            <tr>
              <th scope="col">Token</th>
              <th scope="col" className="num">Mark value</th>
              <th scope="col" className="num">Exit value (base – worst)</th>
              <th scope="col" className="num">Haircut</th>
              <th scope="col" className="num">Days to exit</th>
              <th scope="col">Confidence</th>
              <th scope="col">Limit</th>
            </tr>
          </thead>
          <tbody>
            {r.result.holdings.map((h) => (
              <tr key={h.mint}>
                <th scope="row" data-label="Token">
                  <span className="sym">{h.symbol}</span>
                  <span className="sub mono" title={h.mint}>
                    {amount(h.balance)} · {shortAddress(h.mint)}
                  </span>
                </th>
                <td className="num" data-label="Mark value">{usd(h.markUsd)}</td>
                <td className="num" data-label="Exit value">{range(h.exitBaseUsd, h.exitWorstUsd, usd)}</td>
                <td className="num" data-label="Haircut">{range(h.haircutBase, h.haircutWorst, pct)}</td>
                <td className="num" data-label="Days to exit">{h.daysToExit === null ? '—' : days(h.daysToExit)}</td>
                <td data-label="Confidence">
                  <Badge c={h.confidence} />
                  {h.reason && <span className="sub">{h.reason}</span>}
                </td>
                <td data-label="Limit">
                  <LimitCell h={h} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Excluded r={r} />
      <Attribution />
    </section>
  );
}

function Excluded({ r }: { r: StoredReport }) {
  const e = r.result.excluded;
  const parts = [
    e.overCap > 0 && `${e.overCap} beyond the largest ${r.result.settings.maxHoldings} (${usd(e.overCapUsd)})`,
    e.dust > 0 && `${e.dust} under ${usd(r.result.settings.dustUsd)} each (${usd(e.dustUsd)} in total)`,
    e.unpriced > 0 && `${e.unpriced} with no price`,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="help">Not analysed: {parts.join('; ')}.</p>;
}

function ShareLink({ id }: { id: string }) {
  const url = `${location.origin}/r/${id}`;
  const [copied, setCopied] = useState(false);
  return (
    <div className="row share">
      <label htmlFor="share-url">Share link</label>
      <input id="share-url" className="mono" readOnly value={url} onFocus={(e) => e.target.select()} />
      <button
        type="button"
        className="btn secondary"
        onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Link copied' : ''}
      </span>
    </div>
  );
}

export function ReportView({ r }: { r: StoredReport }) {
  return (
    <article className="report">
      <header className="card">
        <h1>
          Exit report <span className="mono addr" title={r.address}>{shortAddress(r.address)}</span>
        </h1>
        <p className="help">
          {r.wallet.totalHoldings} holdings on Solana · generated {new Date(r.createdAt).toLocaleString()} ·{' '}
          <span className="mono">{r.address}</span>
        </p>
        <ShareLink id={r.id} />
      </header>
      <Totals r={r} />
      <HoldingsTable r={r} />
      <section aria-labelledby="method-h" className="card method">
        <h2 id="method-h">Method and limits</h2>
        <ul>
          {r.method.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>
    </article>
  );
}
