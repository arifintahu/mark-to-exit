import { DurableObject } from 'cloudflare:workers';
import { EMPTY_BUDGET, LIMITS, take, type BudgetState, type Verdict } from './budget';

/**
 * One global instance. Storage calls hold the input gate, so concurrent
 * take() calls run one after another and the count stays exact.
 */
export class ReportBudget extends DurableObject {
  async take(): Promise<Verdict> {
    const prev = (await this.ctx.storage.get<BudgetState>('budget')) ?? EMPTY_BUDGET;
    const d = take(prev, Date.now(), LIMITS);
    if (d.allowed) {
      await this.ctx.storage.put('budget', d.state);
      return { allowed: true, reason: null, retryAfterSec: null };
    }
    return { allowed: false, reason: d.reason, retryAfterSec: d.retryAfterSec };
  }
}
