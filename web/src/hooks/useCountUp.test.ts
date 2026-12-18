import { describe, expect, it } from 'vitest';
import { countUpLabels, countUpStart } from './useCountUp';
import { countUpAt } from '../motion';
import { fmtNum, fmtPct } from '../domain/format';

const num = (v: number) => fmtNum(v) ?? '';

describe('countUpStart', () => {
  it('counts from the number on screen to the new real value', () => {
    expect(countUpStart(-1.2, -1.61)).toBe(-1.2);
    expect(countUpStart(0.4, -1.61)).toBe(0.4);
  });

  it('shows the value at once when there is nothing to count', () => {
    // nothing on screen yet, or no data: "no data" is never counted to or from
    expect(countUpStart(null, 0.5)).toBeNull();
    expect(countUpStart(0.5, null)).toBeNull();
    expect(countUpStart(null, null)).toBeNull();
    // the same value
    expect(countUpStart(0.5, 0.5)).toBeNull();
    // numbers that cannot be drawn
    expect(countUpStart(Number.NaN, 0.5)).toBeNull();
    expect(countUpStart(0.5, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('countUpLabels', () => {
  it('gives screen readers the final value only, on every frame', () => {
    for (let ms = 0; ms <= 700; ms += 50) {
      const shown = countUpAt(-0.4, -1.61, ms, 650);
      expect(countUpLabels(shown, -1.61, num, 'Sin datos').final).toBe('−1.61');
    }
  });

  it('shows the counting number while it moves and lands exactly on the final text', () => {
    const mid = countUpLabels(countUpAt(-0.4, -1.61, 100, 650), -1.61, num, 'Sin datos');
    expect(mid.shown).not.toBe(mid.final);
    const end = countUpLabels(countUpAt(-0.4, -1.61, 650, 650), -1.61, num, 'Sin datos');
    expect(end.shown).toBe('−1.61');
    expect(end.shown).toBe(end.final);
  });

  it('formats with the caller formatter, so a share rounds the same way as everywhere else', () => {
    const pct = (v: number) => fmtPct(v, 0) ?? '';
    expect(countUpLabels(1, 1, pct, 'Sin datos')).toEqual({ shown: '100 %', final: '100 %' });
  });

  it('says "no data" for a missing value instead of a number', () => {
    expect(countUpLabels(null, null, num, 'Sin datos')).toEqual({ shown: 'Sin datos', final: 'Sin datos' });
    expect(countUpLabels(0.3, null, num, 'Sin datos')).toEqual({ shown: 'Sin datos', final: 'Sin datos' });
  });
});
