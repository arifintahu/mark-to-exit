/** Price move that CoinGecko's cost_to_move_*_usd figures refer to. */
export const DEPTH_MOVE = 0.02;
/**
 * Worst case = base x this factor. Validation (2 Dec): AMM-only tokens slipped
 * about 2x the base estimate; RFQ-routed tokens slipped far less.
 */
export const WORST_CASE_FACTOR = 2;
/**
 * Beyond this multiple of measured depth there is no validated estimate.
 * In validation (2 Dec), slippage at 3x depth varied too widely to estimate,
 * so no number, not even a lower bound, is reported past this point.
 */
export const MAX_DEPTH_MULTIPLE = 2;

export type SlippageEstimate =
  | { kind: 'estimate'; base: number; worst: number }
  /** depthMultiple is null when there is no measurable depth at all. */
  | { kind: 'unmeasurable'; depthMultiple: number | null; reason: string };

/**
 * Slippage grows linearly with size, reaching DEPTH_MOVE at one depth unit
 * (base) or WORST_CASE_FACTOR times that (worst), up to MAX_DEPTH_MULTIPLE x
 * depth. Past that, report the size as a multiple of depth and no estimate.
 */
export function linearDepthSlippage(sizeUsd: number, depthUsd: number): SlippageEstimate {
  if (!(depthUsd > 0)) return { kind: 'unmeasurable', depthMultiple: null, reason: 'no measurable depth' };
  if (sizeUsd <= 0) return { kind: 'estimate', base: 0, worst: 0 };
  const ratio = sizeUsd / depthUsd;
  if (ratio > MAX_DEPTH_MULTIPLE) {
    return {
      kind: 'unmeasurable',
      depthMultiple: ratio,
      reason: `position is ${ratio.toFixed(1)}x measured depth, beyond the validated ${MAX_DEPTH_MULTIPLE}x`,
    };
  }
  const base = DEPTH_MOVE * ratio;
  return { kind: 'estimate', base, worst: Math.min(1, base * WORST_CASE_FACTOR) };
}

/**
 * Constant-product fallback: selling S into a pool whose token side is worth X
 * gets an average price X/(X+S) of mid, so slippage = S/(X+S).
 * Concentrated-liquidity pools break this assumption.
 */
export function constantProductSlippage(sizeUsd: number, tokenSideReserveUsd: number): number {
  if (!(tokenSideReserveUsd > 0)) return 1;
  return sizeUsd / (tokenSideReserveUsd + sizeUsd);
}
