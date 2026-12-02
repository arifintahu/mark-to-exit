import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { openStorage } from './sqlite';

const tmpDb = () => join(mkdtempSync(join(tmpdir(), 'mte-')), 'test.db');

describe('openStorage', () => {
  test('store returns values until they expire', async () => {
    let t = 1_000_000;
    const s = openStorage(tmpDb(), { now: () => t });
    await s.store.put('a', 'x', 60);
    expect(await s.store.get('a')).toBe('x');
    t += 60_001;
    expect(await s.store.get('a')).toBeNull();
    s.close();
  });

  test('budget is strict and survives a restart', async () => {
    const path = tmpDb();
    const t = Date.UTC(2026, 11, 2, 10, 0, 5);
    const limits = { perMinute: 2, perDay: 5 };
    let s = openStorage(path, { now: () => t, limits });
    expect((await s.takeBudget()).allowed).toBe(true);
    s.close();
    s = openStorage(path, { now: () => t, limits });
    expect((await s.takeBudget()).allowed).toBe(true);
    expect(await s.takeBudget()).toEqual({ allowed: false, reason: 'minute', retryAfterSec: 55 });
    s.close();
  });
});
