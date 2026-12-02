import type { StoredReport } from '../server/api';

export type { StoredReport };

export interface ReportInput {
  address: string;
  participation: number;
  maxDaysToExit: number | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function readJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new ApiError(body?.error ?? `request failed (${res.status})`, res.status);
  return body as T;
}

export async function createReport(input: ReportInput): Promise<StoredReport> {
  const res = await fetch('/api/report', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  return readJson<StoredReport>(res);
}

export async function fetchReport(id: string): Promise<StoredReport> {
  return readJson<StoredReport>(await fetch(`/api/report/${encodeURIComponent(id)}`));
}
