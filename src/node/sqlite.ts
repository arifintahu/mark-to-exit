// Storage for the VPS: one SQLite file (Node's built-in node:sqlite).
import { DatabaseSync } from 'node:sqlite';
import type { Store } from '../server/app';
import { EMPTY_BUDGET, LIMITS, take, type BudgetLimits, type BudgetState, type Verdict } from '../server/budget';

export interface Storage {
  store: Store;
  /** Strict: one process, and node:sqlite calls are synchronous, so no two calls interleave. */
  takeBudget(): Promise<Verdict>;
  close(): void;
}

export function openStorage(path: string, opts: { now?: () => number; limits?: BudgetLimits } = {}): Storage {
  const now = opts.now ?? Date.now;
  const limits = opts.limits ?? LIMITS;
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS kv_expires ON kv (expires_at);
    CREATE TABLE IF NOT EXISTS budget (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL);
  `);
  const getStmt = db.prepare('SELECT value FROM kv WHERE key = ? AND expires_at > ?');
  const putStmt = db.prepare('INSERT OR REPLACE INTO kv (key, value, expires_at) VALUES (?, ?, ?)');
  const purgeStmt = db.prepare('DELETE FROM kv WHERE expires_at <= ?');
  const getBudget = db.prepare('SELECT state FROM budget WHERE id = 1');
  const putBudget = db.prepare('INSERT OR REPLACE INTO budget (id, state) VALUES (1, ?)');

  let puts = 0;
  const store: Store = {
    async get(key) {
      const row = getStmt.get(key, now()) as { value: string } | undefined;
      return row?.value ?? null;
    },
    async put(key, value, ttlSec) {
      putStmt.run(key, value, now() + ttlSec * 1000);
      // Expired rows are invisible to get(); clear them out now and then.
      if (++puts % 200 === 0) purgeStmt.run(now());
    },
  };

  return {
    store,
    async takeBudget() {
      const row = getBudget.get() as { state: string } | undefined;
      const prev: BudgetState = row ? (JSON.parse(row.state) as BudgetState) : EMPTY_BUDGET;
      const d = take(prev, now(), limits);
      if (d.allowed) {
        putBudget.run(JSON.stringify(d.state));
        return { allowed: true, reason: null, retryAfterSec: null };
      }
      return { allowed: false, reason: d.reason, retryAfterSec: d.retryAfterSec };
    },
    close: () => db.close(),
  };
}
