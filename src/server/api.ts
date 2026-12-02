import { DEFAULT_SETTINGS, type PortfolioResult, type Settings } from '../engine/report';

/** Base58, 32-44 chars: the shape of a Solana address. */
const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const ID_RE = /^[0-9A-Za-z]{12}$/;

export interface ReportRequest {
  address: string;
  settings: Settings;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** Validates the POST /api/report body. Only participation and the day limit are user-set. */
export function parseReportRequest(body: unknown): Parsed<ReportRequest> {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'body must be a JSON object' };
  const b = body as Record<string, unknown>;

  const address = typeof b.address === 'string' ? b.address.trim() : '';
  if (!ADDRESS_RE.test(address)) return { ok: false, error: 'address must be a Solana address (base58, 32-44 characters)' };

  const settings: Settings = { ...DEFAULT_SETTINGS };
  if (b.participation !== undefined) {
    const p = b.participation;
    if (typeof p !== 'number' || !(p > 0 && p <= 1)) return { ok: false, error: 'participation must be a number in (0, 1]' };
    settings.participation = p;
  }
  if (b.maxDaysToExit !== undefined) {
    const d = b.maxDaysToExit;
    if (d !== null && (typeof d !== 'number' || !(d > 0 && d <= 365))) {
      return { ok: false, error: 'maxDaysToExit must be null or a number in (0, 365]' };
    }
    settings.maxDaysToExit = d;
  }
  return { ok: true, value: { address, settings } };
}

export const isReportId = (s: string) => ID_RE.test(s);

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export function newReportId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  // 256 % 62 bias is negligible for share-link ids.
  return Array.from(bytes, (x) => ALPHABET[x % 62]).join('');
}

/** What is stored and served for a share link. Derived results only, no raw CoinGecko responses. */
export interface StoredReport {
  id: string;
  createdAt: string;
  address: string;
  wallet: { totalValueUsd: number; totalHoldings: number };
  result: PortfolioResult;
  method: { version: 1; notes: string[] };
}

export const METHOD_NOTES = [
  'Exit estimates use CoinGecko 2% depth summed over Solana DEX markets: base = 2% x size/depth, worst = 2 x base.',
  'Positions above 2x measured depth, or without CoinGecko depth, are unmeasurable: no number is given.',
  'Days to exit = position / (participation x 24h Solana DEX volume). It assumes volume stays at the last 24h level.',
  'Estimates are for selling into USDC at the time of the report. Not financial advice.',
];
