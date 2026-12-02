import { useEffect, useId, useState, type FormEvent } from 'react';
import type { ReportInput } from './api';
import { shortAddress } from './format';
import { squadsVaultAddress } from './squads';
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
    if (!(p > 0 && p <= 100)) return setError('Share of daily volume must be between 0 and 100%.');
    const d = maxDays.trim() === '' ? null : Number(maxDays);
    if (d !== null && !(d > 0 && d <= 365)) return setError('Day limit must be between 0 and 365, or empty for none.');
    setError(null);
    onSubmit({ address: isSquads && vault ? vault : a, participation: p / 100, maxDaysToExit: d });
  }

  return (
    <form className="card form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={`${id}-addr`}>Wallet or Squads address</label>
        <input
          id={`${id}-addr`}
          className="mono"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="e.g. 7xKX…AsU"
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${id}-addr-help`}
        />
        <p id={`${id}-addr-help`} className="help">
          Read-only. Nothing is signed or sent.
        </p>
      </div>

      <div className="row wrap">
        <label className="check">
          <input type="checkbox" checked={isSquads} onChange={(e) => setIsSquads(e.target.checked)} />
          This is a Squads multisig: analyse its vault
        </label>
        {isSquads && vault && (
          <span className="help" title={vault}>
            Vault #0: <span className="mono">{shortAddress(vault)}</span>
          </span>
        )}
      </div>

      <div className="row wrap">
        {wallets.map((w) => (
          <button key={w.name} type="button" className="btn secondary" onClick={() => fillFromWallet(w)}>
            <img src={w.icon} alt="" width={18} height={18} />
            Use address from {w.name}
          </button>
        ))}
        {sample && (
          <button type="button" className="btn secondary" onClick={() => (setAddress(sample.address), setIsSquads(false))}>
            Try a sample: {sample.label}
          </button>
        )}
      </div>

      <fieldset className="row wrap">
        <legend className="sr-only">Exit settings</legend>
        <div className="field narrow">
          <label htmlFor={`${id}-part`}>Share of daily volume you sell</label>
          <div className="suffix">
            <input id={`${id}-part`} type="number" inputMode="decimal" min={1} max={100} step={1} value={participationPct} onChange={(e) => setParticipationPct(e.target.value)} />
            <span aria-hidden="true">%</span>
          </div>
        </div>
        <div className="field narrow">
          <label htmlFor={`${id}-days`}>Limit: max days to exit</label>
          <div className="suffix">
            <input id={`${id}-days`} type="number" inputMode="decimal" min={0} max={365} step={0.5} value={maxDays} onChange={(e) => setMaxDays(e.target.value)} aria-describedby={`${id}-days-help`} />
            <span aria-hidden="true">days</span>
          </div>
          <p id={`${id}-days-help`} className="help">
            Leave empty for no limit.
          </p>
        </div>
      </fieldset>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="btn primary" disabled={busy} aria-busy={busy}>
        {busy ? 'Estimating… (up to ~10 s)' : 'Estimate exit value'}
      </button>
    </form>
  );
}
