import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '../engine/report';
import { isReportId, newReportId, parseReportRequest } from './api';

const ADDR = 'FVhQ3QHvXudWSdGix2sdcG47YmrmUxRhf3KCBmiKfekf';

describe('parseReportRequest', () => {
  test('accepts an address and applies defaults', () => {
    expect(parseReportRequest({ address: ` ${ADDR} ` })).toEqual({ ok: true, value: { address: ADDR, settings: DEFAULT_SETTINGS } });
  });

  test('accepts user settings, including no day limit', () => {
    const r = parseReportRequest({ address: ADDR, participation: 0.25, maxDaysToExit: null });
    expect(r).toEqual({ ok: true, value: { address: ADDR, settings: { ...DEFAULT_SETTINGS, participation: 0.25, maxDaysToExit: null } } });
  });

  test.each([
    [null, 'body must be a JSON object'],
    [{ address: '0xabc' }, 'address must be a Solana address (base58, 32-44 characters)'],
    [{ address: ADDR.replace('F', '0') }, 'address must be a Solana address (base58, 32-44 characters)'],
    [{ address: ADDR, participation: 0 }, 'participation must be a number in (0, 1]'],
    [{ address: ADDR, participation: '0.1' }, 'participation must be a number in (0, 1]'],
    [{ address: ADDR, maxDaysToExit: -1 }, 'maxDaysToExit must be null or a number in (0, 365]'],
  ])('rejects %j', (body, error) => {
    expect(parseReportRequest(body)).toEqual({ ok: false, error });
  });
});

test('report ids are 12 alphanumeric chars and validate', () => {
  const id = newReportId();
  expect(isReportId(id)).toBe(true);
  expect(isReportId('../etc')).toBe(false);
});
