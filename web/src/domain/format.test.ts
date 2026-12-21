import { describe, expect, it } from 'vitest';
import { cellSizeKm } from './format';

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
