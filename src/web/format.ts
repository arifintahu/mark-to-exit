const usdFull = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const usdCompact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
const qty = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 });
const qtyCompact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });

/** $1,234.56 below a million, $41.96M above. */
export const usd = (n: number) => (Math.abs(n) >= 1e6 ? usdCompact : usdFull).format(n);

export const amount = (n: number) => (Math.abs(n) >= 1e6 ? qtyCompact : qty).format(n);

/** 0.0123 -> "1.23%"; tiny non-zero values stay visible as "<0.01%". */
export function pct(x: number): string {
  if (x > 0 && x < 0.0001) return '<0.01%';
  return `${(x * 100).toFixed(2)}%`;
}

export function days(d: number): string {
  if (d === 0) return 'now';
  if (d < 0.1) return '<0.1 days';
  if (d < 10) return `${d.toFixed(1)} days`;
  return `${Math.round(d).toLocaleString('en-US')} days`;
}

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
