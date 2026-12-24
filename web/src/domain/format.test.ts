import { describe, expect, it, vi } from 'vitest';
import { cellSizeKm, fmtKm2 } from './format';

describe('fmtKm2', () => {
  it('rounds to whole square kilometres and sets the thousands apart with a narrow space', () => {
    expect(fmtKm2(236.4)).toBe('236 km²');
    expect(fmtKm2(7489.5)).toBe('7\u202f490 km²');
    expect(fmtKm2(112641.6)).toBe('112\u202f642 km²');
    expect(fmtKm2(1234567)).toBe('1\u202f234\u202f567 km²');
  });

  it('does without the language data of the browser, which takes long to load the first time', () => {
    const locale = vi.spyOn(Number.prototype, 'toLocaleString');
    fmtKm2(112641.6);
    expect(locale).not.toHaveBeenCalled();
    locale.mockRestore();
  });
});

describe('cellSizeKm', () => {
  it('quotes small cells to one decimal and larger cells in whole kilometres', () => {
    expect(cellSizeKm(0.05)).toBe('5.6'); // CHIRPS
    expect(cellSizeKm(0.25)).toBe('28'); // ERA5
    expect(cellSizeKm(1)).toBe('111'); // seasonal outlook
  });

  it('switches format at 10 km', () => {
    expect(cellSizeKm(0.089)).toBe('9.9');
    expect(cellSizeKm(0.09)).toBe('10');
  });
});
