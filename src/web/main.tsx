import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AddressForm } from './AddressForm';
import { createReport, fetchReport, type ReportInput, type StoredReport } from './api';
import { ReportView } from './ReportView';
import './styles.css';

/**
 * Marinade DAO treasury, as published by Marinade:
 * https://help.marinade.finance/en/articles/12046462-the-mnde-token
 */
const SAMPLE = { address: 'B56RWQGf9RFw7t8gxPzrRvk5VRmB5DoF94aLoJ25YtvG', label: 'Marinade DAO treasury' };

const reportIdFromPath = (p: string) => /^\/r\/([0-9A-Za-z]{12})$/.exec(p)?.[1] ?? null;

type Loaded = { id: string; report: StoredReport } | { id: string; error: string };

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

  const onSubmit = useCallback(async (input: ReportInput) => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const report = await createReport(input);
      setLoaded({ id: report.id, report });
      history.pushState(null, '', `/r/${report.id}`);
      setPath(location.pathname);
      mainRef.current?.focus();
    } catch (e) {
      setSubmitError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }, []);

  const goHome = (e: React.MouseEvent) => {
    e.preventDefault();
    history.pushState(null, '', '/');
    setPath('/');
  };

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="top">
        <a href="/" onClick={goHome} className="brand">
          Mark-to-Exit
        </a>
        <span className="tag">What would a full sale of this Solana wallet actually return?</span>
      </header>
      <main id="main" ref={mainRef} tabIndex={-1}>
        {!id && (
          <>
            <section className="intro">
              <h1>Mark value is not exit value</h1>
              <p>
                Paste a Solana wallet or Squads vault. For each holding you get the price impact of selling it all now, how many days a
                quiet exit takes, and which positions break your limit. Tokens whose depth cannot be measured are labelled, never guessed.
              </p>
            </section>
            {submitError && (
              <p className="card error" role="alert">
                {submitError}
              </p>
            )}
            <AddressForm busy={submitting} onSubmit={onSubmit} sample={SAMPLE} />
          </>
        )}
        {id && !current && (
          <p className="card" aria-live="polite">
            Loading report…
          </p>
        )}
        {current && 'error' in current && (
          <p className="card error" role="alert">
            {current.error}
          </p>
        )}
        {current && 'report' in current && <ReportView r={current.report} />}
      </main>
      <footer className="foot">
        <p>
          <strong>Not financial advice.</strong> Estimates from public market data at the time of the report; real fills differ.
          Read-only: this app never asks your wallet to sign anything.
        </p>
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
