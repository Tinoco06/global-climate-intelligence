const MINUS = '−';

/** Numbers use a true minus sign and a decimal point; null -> em dash placeholder is NOT used: callers decide. */
export function fmtNum(v: number | null | undefined, digits = 2): string | null {
  if (v === null || v === undefined || Number.isNaN(v)) return null;
  const s = Math.abs(v).toFixed(digits);
  const neg = v < 0 && Number(s) !== 0;
  return `${neg ? MINUS : ''}${s}`;
}

export function fmtPct(fraction: number | null | undefined, digits = 1): string | null {
  if (fraction === null || fraction === undefined || Number.isNaN(fraction)) return null;
  return `${(fraction * 100).toFixed(digits)} %`;
}

export function fmtKm2(v: number): string {
  return `${Math.round(v).toLocaleString('en-US').replace(/,/g, ' ')} km²`;
}
