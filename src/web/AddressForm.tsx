import { useEffect, useId, useState, type FormEvent } from 'react';
import type { ReportInput } from './api';
import { shortAddress } from './format';
import { squadsVaultAddress } from './squads';
import { Tip } from './Tip';
import { listWallets, watchWallets, type WalletOption } from './wallet';

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

interface Props {
  busy: boolean;
  onSubmit(input: ReportInput): void;
  /** Public demo address, so anyone can try it without connecting a wallet. */
  sample?: { address: string; label: string };
}

export function AddressForm({ busy, onSubmit, sample }: Props) {
  const id = useId();
  const [address, setAddress] = useState('');
  const [isSquads, setIsSquads] = useState(false);
  const [derived, setDerived] = useState<{ from: string; vault: string | null } | null>(null);
  const [participationPct, setParticipationPct] = useState('10');
  const [maxDays, setMaxDays] = useState('3');
  const [error, setError] = useState<string | null>(null);
  const [wallets, setWallets] = useState<WalletOption[]>(() => listWallets());

  useEffect(() => watchWallets(setWallets), []);

  // Squads: the funds live in the vault PDA, not the multisig account itself.
  const trimmed = address.trim();
  const wantVault = isSquads && ADDRESS_RE.test(trimmed);
  const vault = wantVault && derived?.from === trimmed ? derived.vault : null;
  useEffect(() => {
    if (!wantVault) return;
    let live = true;
    squadsVaultAddress(trimmed)
      .then((v) => live && setDerived({ from: trimmed, vault: v }))
      .catch(() => live && setDerived({ from: trimmed, vault: null }));
    return () => {
      live = false;
    };
  }, [trimmed, wantVault]);

  async function fillFromWallet(w: WalletOption) {
    setError(null);
    try {
      setAddress(await w.connect());
      setIsSquads(false);
    } catch (e) {
      setError(`${w.name}: ${(e as Error).message}`);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const a = address.trim();
    if (!ADDRESS_RE.test(a)) return setError('Enter a Solana address (base58, 32-44 characters).');
    if (isSquads && !vault) return setError('Could not derive the Squads vault for this address.');
    const p = Number(participationPct);
    if (!(p > 0 && p <= 100)) return setError('The share of daily trading must be between 0 and 100%.');
    const d = maxDays.trim() === '' ? null : Number(maxDays);
    if (d !== null && !(d > 0 && d <= 365)) return setError('Day limit must be between 0 and 365, or empty for none.');
    setError(null);
    onSubmit({ address: isSquads && vault ? vault : a, participation: p / 100, maxDaysToExit: d });
  }

  const limitText = maxDays.trim() === '' ? 'no day limit' : `flag anything over ${maxDays} days`;

  return (
    <form className="card form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={`${id}-addr`}>Solana wallet address</label>
        <div className="inline">
          <input
            id={`${id}-addr`}
            className="addr"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Paste a Solana address"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${id}-addr-help`}
          />
          <button type="submit" className="btn primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Checking…' : 'Check sale value'}
          </button>
        </div>
        <p id={`${id}-addr-help`} className="help">
          {busy ? 'Reading balances and market depth; this takes up to ~10 seconds.' : 'Any Solana wallet or Squads shared wallet. Nothing is signed or sent: we only read public balances.'}
        </p>
      </div>

      <div className="inline">
        {wallets.map((w) => (
          <button key={w.name} type="button" className="btn" onClick={() => fillFromWallet(w)}>
            <img src={w.icon} alt="" width={18} height={18} />
            Use my {w.name} address
          </button>
        ))}
        {sample && (
          <button type="button" className="btn" onClick={() => (setAddress(sample.address), setIsSquads(false))}>
            Try: {sample.label}
          </button>
        )}
        <label className="check">
          <input type="checkbox" checked={isSquads} onChange={(e) => setIsSquads(e.target.checked)} />
          It’s a Squads shared wallet
        </label>
        <span className="help">
          <Tip term="Squads shared wallet">
            Squads is a Solana wallet that several people control together (a multisig), often used by teams and DAOs. Its funds sit in a separate “vault” address; tick this and paste the Squads address, and we look up the vault for you.
          </Tip>
        </span>
        {isSquads && vault && (
          <span className="help" title={vault}>
            Analysing vault #0: <span className="mono">{shortAddress(vault)}</span>
          </span>
        )}
      </div>

      <details className="assume">
        <summary>
          Assumptions: you sell slowly, at most {participationPct || '?'}% of each token’s daily trading · {limitText}
        </summary>
        <fieldset className="settings" style={{ border: 0, padding: 0, margin: '14px 0 0' }}>
          <legend className="sr-only">Exit assumptions</legend>
          <div className="field">
            <label htmlFor={`${id}-part`}>Sell at most this share of daily trading</label>
            <span className="suffix">
              <input id={`${id}-part`} type="number" inputMode="decimal" min={1} max={100} step={1} value={participationPct} onChange={(e) => setParticipationPct(e.target.value)} />
              <span aria-hidden="true">%</span>
            </span>
            <p className="help">Lower is gentler on the price but slower.</p>
          </div>
          <div className="field">
            <label htmlFor={`${id}-days`}>Flag holdings that take longer than</label>
            <span className="suffix">
              <input id={`${id}-days`} type="number" inputMode="decimal" min={0} max={365} step={0.5} value={maxDays} onChange={(e) => setMaxDays(e.target.value)} aria-describedby={`${id}-days-help`} />
              <span aria-hidden="true">days</span>
            </span>
            <p id={`${id}-days-help`} className="help">
              Empty means no limit.
            </p>
          </div>
        </fieldset>
      </details>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
