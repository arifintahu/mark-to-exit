import { linearDepthSlippage } from './slippage';

/** Exits are priced into USDC, so holding USDC needs no trade. */
export const QUOTE_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

/** One wallet holding, already joined with its market data by the caller. */
export interface HoldingInput {
  mint: string;
  symbol: string;
  balance: number;
  priceUsd: number | null;
  /** Sum of CoinGecko 2% sell-side depth over Solana DEX markets; null when the token has none. */
  depthUsd: number | null;
  /**
   * Total reserve of the token's Solana pools. Shown as context only: a
   * constant-product estimate from reserves missed actual slippage by up to
   * 4.4x in validation (2 Dec), so it never becomes an exit number.
   */
  poolReserveUsd: number | null;
  /** 24h volume across the token's Solana DEX pools. */
  dailyVolumeUsd: number | null;
}

export interface Settings {
  /** Share of daily volume one seller can take without moving the price. */
  participation: number;
  /** Limit: no holding should take longer than this to exit. null = no limit. */
  maxDaysToExit: number | null;
  /** Holdings worth less than this are not analysed. */
  dustUsd: number;
  /** Only the largest holdings are analysed, to bound API calls. */
  maxHoldings: number;
}

export const DEFAULT_SETTINGS: Settings = {
  participation: 0.1,
  maxDaysToExit: 3,
  dustUsd: 10,
  maxHoldings: 25,
};

/**
 * exact: no trade needed (USDC).
 * validated: CoinGecko depth, within the size range the validation harness covers.
 * unmeasurable: no number is given.
 */
export type Confidence = 'exact' | 'validated' | 'unmeasurable';

export interface Breach {
  rule: 'maxDaysToExit';
  status: 'exceeded' | 'unverifiable';
  detail: string;
}

export interface HoldingResult {
  mint: string;
  symbol: string;
  balance: number;
  priceUsd: number;
  markUsd: number;
  confidence: Confidence;
  haircutBase: number | null;
  haircutWorst: number | null;
  exitBaseUsd: number | null;
  exitWorstUsd: number | null;
  daysToExit: number | null;
  breaches: Breach[];
  /** Why there is no estimate. */
  reason: string | null;
  /** Context for unmeasurable holdings; never used to compute exit value. */
  poolReserveUsd: number | null;
  /**
   * Position size as a multiple of measured CoinGecko depth; null without depth.
   * Optional only because reports stored before it existed lack it.
   */
  depthMultiple?: number | null;
}

export interface PortfolioResult {
  settings: Settings;
  holdings: HoldingResult[];
  excluded: { dust: number; dustUsd: number; overCap: number; overCapUsd: number; unpriced: number };
  totals: {
    markUsd: number;
    /** Mark value of holdings that have an exit estimate; the exit totals cover only these. */
    estimatedMarkUsd: number;
    exitBaseUsd: number;
    exitWorstUsd: number;
    unmeasurableMarkUsd: number;
    breaches: number;
  };
}

type Slip = Pick<HoldingResult, 'confidence' | 'haircutBase' | 'haircutWorst' | 'reason'>;

function estimateSlippage(h: HoldingInput, markUsd: number): Slip {
  if (h.mint === QUOTE_MINT) return { confidence: 'exact', haircutBase: 0, haircutWorst: 0, reason: null };

  if (h.depthUsd !== null && h.depthUsd > 0) {
    const e = linearDepthSlippage(markUsd, h.depthUsd);
    return e.kind === 'estimate'
      ? { confidence: 'validated', haircutBase: e.base, haircutWorst: e.worst, reason: null }
      : { confidence: 'unmeasurable', haircutBase: null, haircutWorst: null, reason: e.reason };
  }

  return {
    confidence: 'unmeasurable',
    haircutBase: null,
    haircutWorst: null,
    reason:
      h.poolReserveUsd !== null && h.poolReserveUsd > 0
        ? 'no CoinGecko depth for this token; pool reserves alone do not predict exit slippage reliably'
        : 'no measurable depth on Solana DEXs',
  };
}

function daysToExit(h: HoldingInput, markUsd: number, s: Settings): number | null {
  if (h.mint === QUOTE_MINT) return 0;
  if (h.dailyVolumeUsd === null || !(h.dailyVolumeUsd > 0)) return null;
  return markUsd / (s.participation * h.dailyVolumeUsd);
}

function checkLimits(days: number | null, s: Settings): Breach[] {
  if (s.maxDaysToExit === null) return [];
  if (days === null) return [{ rule: 'maxDaysToExit', status: 'unverifiable', detail: 'no Solana DEX volume data' }];
  if (days > s.maxDaysToExit) {
    return [{ rule: 'maxDaysToExit', status: 'exceeded', detail: `${days.toFixed(1)} days > ${s.maxDaysToExit} day limit` }];
  }
  return [];
}

type Selectable = Pick<HoldingInput, 'balance' | 'priceUsd'>;
export type Excluded = PortfolioResult['excluded'];

/**
 * Drops unpriced and dust holdings and keeps the largest maxHoldings by value.
 * Exported so the server can fetch market data only for what gets analysed.
 */
export function selectHoldings<T extends Selectable>(inputs: T[], s: Settings) {
  const excluded: Excluded = { dust: 0, dustUsd: 0, overCap: 0, overCapUsd: 0, unpriced: 0 };
  const priced: { h: T; markUsd: number; priceUsd: number }[] = [];
  for (const h of inputs) {
    if (h.priceUsd === null || !(h.priceUsd > 0)) {
      excluded.unpriced++;
      continue;
    }
    const markUsd = h.balance * h.priceUsd;
    if (markUsd < s.dustUsd) {
      excluded.dust++;
      excluded.dustUsd += markUsd;
      continue;
    }
    priced.push({ h, markUsd, priceUsd: h.priceUsd });
  }
  priced.sort((a, b) => b.markUsd - a.markUsd);
  for (const p of priced.slice(s.maxHoldings)) {
    excluded.overCap++;
    excluded.overCapUsd += p.markUsd;
  }
  return { selected: priced.slice(0, s.maxHoldings), excluded };
}

export function evaluatePortfolio(inputs: HoldingInput[], s: Settings, excludedBefore?: Excluded): PortfolioResult {
  const { selected, excluded: found } = selectHoldings(inputs, s);
  // When the caller already filtered, add what it dropped so the report stays complete.
  const excluded = excludedBefore
    ? (Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v + excludedBefore[k as keyof Excluded]])) as Excluded)
    : found;

  const holdings = selected.map(({ h, markUsd, priceUsd }): HoldingResult => {
    const slip = estimateSlippage(h, markUsd);
    const days = daysToExit(h, markUsd, s);
    return {
      mint: h.mint,
      symbol: h.symbol,
      balance: h.balance,
      priceUsd,
      markUsd,
      ...slip,
      exitBaseUsd: slip.haircutBase === null ? null : markUsd * (1 - slip.haircutBase),
      exitWorstUsd: slip.haircutWorst === null ? null : markUsd * (1 - slip.haircutWorst),
      daysToExit: days,
      breaches: checkLimits(days, s),
      poolReserveUsd: h.poolReserveUsd,
      depthMultiple: h.depthUsd !== null && h.depthUsd > 0 ? markUsd / h.depthUsd : null,
    };
  });

  const totals = { markUsd: 0, estimatedMarkUsd: 0, exitBaseUsd: 0, exitWorstUsd: 0, unmeasurableMarkUsd: 0, breaches: 0 };
  for (const x of holdings) {
    totals.markUsd += x.markUsd;
    totals.breaches += x.breaches.length;
    if (x.exitBaseUsd === null || x.exitWorstUsd === null) {
      totals.unmeasurableMarkUsd += x.markUsd;
    } else {
      totals.estimatedMarkUsd += x.markUsd;
      totals.exitBaseUsd += x.exitBaseUsd;
      totals.exitWorstUsd += x.exitWorstUsd;
    }
  }

  return { settings: s, holdings, excluded, totals };
}
