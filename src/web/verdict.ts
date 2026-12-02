import type { PortfolioResult } from '../engine/report';
import { usd } from './format';

/** Names, joined for a sentence: "A", "A and B", "A, B and 2 more". */
function names(list: string[]): string {
  if (list.length <= 1) return list.join('');
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, 2).join(', ')} and ${list.length - 2} more`;
}

/**
 * One or two plain sentences that answer "so what does this mean for me?",
 * for readers who do not know trading terms.
 */
export function verdict(r: PortfolioResult): string[] {
  const t = r.totals;
  const out: string[] = [];
  const tooBig = r.holdings.filter((h) => h.confidence === 'unmeasurable').map((h) => h.symbol);
  const measurable = t.markUsd - t.unmeasurableMarkUsd;

  if (r.holdings.length === 0) {
    return ['We found nothing in this wallet worth analysing: every holding was too small or had no price.'];
  }

  if (tooBig.length === 0) {
    const lost = t.estimatedMarkUsd - t.exitBaseUsd;
    out.push(
      `If you sold everything today, you would likely get about ${usd(t.exitBaseUsd)} back, ${usd(lost)} less than the ${usd(t.markUsd)} it is marked at.`,
    );
  } else if (measurable > 0) {
    out.push(
      `If you sold everything today, you would likely get about ${usd(t.exitBaseUsd)} for the ${usd(t.estimatedMarkUsd)} we can measure. ` +
        `The other ${usd(t.unmeasurableMarkUsd)} (${names(tooBig)}) is too big for the market to absorb, so we can't say what selling it would fetch.`,
    );
  } else {
    out.push(
      `We can't say what selling these holdings would fetch: ${names(tooBig)} ${tooBig.length === 1 ? 'is' : 'are'} too big for the market to absorb, or ${tooBig.length === 1 ? 'has' : 'have'} no market data.`,
    );
  }

  const over = r.holdings.filter((h) => h.breaches.some((b) => b.status === 'exceeded')).map((h) => h.symbol);
  const unknown = r.holdings.filter((h) => h.breaches.some((b) => b.status === 'unverifiable')).map((h) => h.symbol);
  const limit = r.settings.maxDaysToExit;
  if (limit !== null && over.length > 0) {
    out.push(`Selling slowly, ${names(over)} would take longer than your ${limit}-day limit.`);
  }
  if (limit !== null && unknown.length > 0) {
    out.push(`For ${names(unknown)} we have no trading data, so we can't check the ${limit}-day limit.`);
  }
  return out;
}
