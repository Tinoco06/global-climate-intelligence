import { describe, expect, it } from 'vitest';
import { pctFigure } from './Share';
import { fmtPct } from '../domain/format';

describe('pctFigure', () => {
  it('is the whole-number percentage without its unit', () => {
    expect(pctFigure(1)).toBe('100');
    expect(pctFigure(0.154)).toBe('15');
    expect(pctFigure(0)).toBe('0');
  });

  it('rounds exactly as the share is written everywhere else', () => {
    for (const v of [0, 0.004, 0.005, 0.0149, 0.155, 0.5, 0.995, 0.9951, 1]) {
      expect(`${pctFigure(v)} %`).toBe(fmtPct(v, 0));
    }
  });
});
