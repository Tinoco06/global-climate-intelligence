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

/** Whole square kilometres, thousands set apart. Not with toLocaleString: its first call loads the browser's language data. */
export function fmtKm2(v: number): string {
  return `${String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ' ')} km²`;
}

/** Length of one degree of latitude, km: the size of a grid cell is quoted from it. */
const KM_PER_DEGREE = 111.2;

/** Approximate side of a grid cell in km: one decimal below 10 km ("5.6"), whole above ("28"). */
export function cellSizeKm(resolutionDeg: number): string {
  const km = resolutionDeg * KM_PER_DEGREE;
  return km < 10 ? km.toFixed(1) : String(Math.round(km));
}
