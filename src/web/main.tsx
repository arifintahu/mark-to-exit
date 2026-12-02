import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AddressForm } from './AddressForm';
import { createReport, fetchReport, type ReportInput, type StoredReport } from './api';
import { Attribution, ReportView } from './ReportView';
import './styles.css';

/**
 * Marinade DAO treasury, as published by Marinade:
 * https://help.marinade.finance/en/articles/12046462-the-mnde-token
 */
const SAMPLE = { address: 'B56RWQGf9RFw7t8gxPzrRvk5VRmB5DoF94aLoJ25YtvG', label: 'Marinade DAO treasury' };
/** A stored report of the sample, shown on the home page as a dated snapshot. */
const SAMPLE_REPORT_ID = 'GSCXWa9mk1t7';
const KNOWN_NAMES: Record<string, string> = { [SAMPLE.address]: SAMPLE.label };

const reportIdFromPath = (p: string) => /^\/r\/([0-9A-Za-z]{12})$/.exec(p)?.[1] ?? null;

type Loaded = { id: string; report: StoredReport } | { id: string; error: string };

function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <rect x="2" y="4" width="24" height="6" rx="2" fill="#E8EEF5"></rect>
      <rect x="2" y="12" width="15" height="6" rx="2" fill="#3DDC97"></rect>
      <rect x="2" y="20" width="6" height="6" rx="2" fill="#F5B83D"></rect>
    </svg>
  );
}

function Example({ open }: { open(e: React.MouseEvent, href: string): void }) {
  // Snapshot of a real report (2 Dec 2026), linked to the stored report itself.
  return (
    <aside className="card example" aria-labelledby="ex-h">
      <div className="example-head">
        <p className="eyebrow">Example · snapshot 2 Dec 2026</p>
        <p className="mono muted" style={{ margin: 0, fontSize: 13 }}>
          B56R…YtvG
        </p>
      </div>
      <h2 id="ex-h">{SAMPLE.label}</h2>
      <div className="pair">
        <div>
          <p className="muted" style={{ fontSize: 13 }}>
            Marked at
          </p>
          <p className="big">$3.66M</p>
        </div>
        <div>
          <p className="muted" style={{ fontSize: 13 }}>
            Measurable exit
          </p>
          <p className="big mint">$3,083</p>
        </div>
      </div>
      <div>
        <div className="gapbar" role="img" aria-label="Of $3.66M marked, $3,083 has an exit estimate; 99.9% cannot be measured">
          <div className="exit" style={{ width: '0.6%' }}></div>
          <div className="unm hatch"></div>
        </div>
        <div className="legend" style={{ marginTop: 10 }}>
          <span>
            <i className="swatch bg-mint" aria-hidden="true"></i>Exit estimate
          </span>
          <span>
            <i className="swatch hatch" aria-hidden="true"></i>Unmeasurable (99.9%)
          </span>
        </div>
      </div>
      <p className="note">
        <strong>MNDE is 478× its measured depth.</strong> Selling it at 10% of daily volume takes about 8,397 days, against a 3-day limit.
      </p>
      <a href={`/r/${SAMPLE_REPORT_ID}`} className="btn" style={{ alignSelf: 'flex-start' }} onClick={(e) => open(e, `/r/${SAMPLE_REPORT_ID}`)}>
        Open the full report <span aria-hidden="true">→</span>
      </a>
      <Attribution />
    </aside>
  );
}

function Home({ busy, error, onSubmit, open }: { busy: boolean; error: string | null; onSubmit(i: ReportInput): void; open(e: React.MouseEvent, href: string): void }) {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="pill">
            <span className="dot" aria-hidden="true"></span>
            Read-only liquidity check for Solana wallets and Squads vaults
          </p>
          <h1>
            Mark value is not <em>exit value.</em>
          </h1>
          <p className="lede">
            See what a full sale of every holding would actually return, how many days a quiet exit takes, and which positions break your
            limits. Tokens we cannot measure are labelled, never guessed.
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <AddressForm busy={busy} onSubmit={onSubmit} sample={SAMPLE} />
        </div>
        <Example open={open} />
      </section>

      <section id="how" className="section" aria-labelledby="how-h">
        <h2 id="how-h">How it works</h2>
        <div className="steps">
          <div className="card step">
            <p className="num-label">01 · Balances</p>
            <h3>Read the wallet</h3>
            <p>Holdings and prices from CoinGecko&apos;s onchain wallet balances. A Squads multisig resolves to its vault.</p>
          </div>
          <div className="card step">
            <p className="num-label">02 · Depth</p>
            <h3>Measure what a sale moves</h3>
            <p>CoinGecko&apos;s 2% depth on every Solana DEX market for the token, and its 24h volume for days to exit.</p>
          </div>
          <div className="card step">
            <p className="num-label">03 · Honesty</p>
            <h3>Estimate, or say we can&apos;t</h3>
            <p>A base and worst-case haircut up to 2× measured depth. Beyond that, or with no depth data: unmeasurable, with the reason.</p>
          </div>
        </div>
      </section>

      <section id="validation" className="section card trust" aria-labelledby="val-h">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 id="val-h">Calibrated on real swap quotes</h2>
          <p>
            Before building the app, the model was tested on 18 Solana tokens, from SOL-sized liquidity to small caps, against live aggregator
            quotes at 0.1× to 3× of each token&apos;s measured depth. The worst case and the 2× cutoff come from that test.
          </p>
        </div>
        <div className="stats">
          <div className="stat">
            <b>2× base</b>
            <span>worst case, from tokens that only trade on AMMs</span>
          </div>
          <div className="stat">
            <b>2× depth</b>
            <span>past this, no number: slippage ranged from 0.2% to 33%</span>
          </div>
        </div>
      </section>
    </>
  );
}

function App() {
  const [path, setPath] = useState(location.pathname);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  // Deep link: /r/:id loads a stored report, unless we already hold it.
  const id = reportIdFromPath(path);
  const current = loaded && loaded.id === id ? loaded : null;
  useEffect(() => {
    if (!id || current) return;
    let live = true;
    fetchReport(id)
      .then((report) => live && setLoaded({ id, report }))
      .catch((e: Error) => live && setLoaded({ id, error: e.message }));
    return () => {
      live = false;
    };
  }, [id, current]);

  const go = useCallback((href: string) => {
    history.pushState(null, '', href);
    setPath(location.pathname);
    scrollTo(0, 0);
    mainRef.current?.focus();
  }, []);

  const open = (e: React.MouseEvent, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    go(href);
  };

  const onSubmit = useCallback(
    async (input: ReportInput) => {
      setSubmitting(true);
      setSubmitError(null);
      try {
        const report = await createReport(input);
        setLoaded({ id: report.id, report });
        go(`/r/${report.id}`);
      } catch (e) {
        setSubmitError((e as Error).message);
      } finally {
        setSubmitting(false);
      }
    },
    [go],
  );

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="wrap top">
        <a href="/" className="brand" onClick={(e) => open(e, '/')}>
          <Logo />
          Mark-to-Exit
        </a>
        {id ? (
          <a href="/" className="btn" onClick={(e) => open(e, '/')}>
            New report
          </a>
        ) : (
          <nav className="nav" aria-label="Main">
            <a href="#how">How it works</a>
            <a href="#validation">Validation</a>
          </nav>
        )}
      </header>
      <main id="main" ref={mainRef} tabIndex={-1} className="wrap">
        {!id && <Home busy={submitting} error={submitError} onSubmit={onSubmit} open={open} />}
        {id && !current && (
          <p className="card" aria-live="polite">
            Loading report…
          </p>
        )}
        {current && 'error' in current && (
          <p className="error" role="alert">
            {current.error}
          </p>
        )}
        {current && 'report' in current && <ReportView r={current.report} title={KNOWN_NAMES[current.report.address]} />}
      </main>
      <footer className="wrap foot">
        <p>
          <strong>Not financial advice.</strong> Estimates from public market data at the time of the report; real fills differ. Read-only:
          this app never asks a wallet to sign anything.
        </p>
        <Attribution />
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
