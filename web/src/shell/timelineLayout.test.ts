import { describe, expect, it } from 'vitest';
import { FORECAST_SLOTS, GAP_SLOTS, observationSlots, slotAt, stripLayout, xOfSlot } from './timelineLayout';

describe('stripLayout', () => {
  it('divides the width into the 36 dekads of the year, one column each', () => {
    const l = stripLayout({ width: 720, rows: 1, compact: false, forecast: false });
    expect(l.total).toBe(36);
    expect(l.gutter).toBe(0);
    expect(l.slotW).toBe(20);
    expect(l.gap).toBe(2);
    expect(xOfSlot(l, 0)).toBe(0);
    expect(xOfSlot(l, 35)).toBe(700);
  });

  it('draws one tall strip, or thin strips with a label gutter when there are several rows', () => {
    const one = stripLayout({ width: 720, rows: 1, compact: false, forecast: false });
    expect([one.top, one.stripeH, one.stripesBottom, one.height]).toEqual([14, 32, 46, 58]);
    const two = stripLayout({ width: 804, rows: 2, compact: false, forecast: false });
    expect(two.gutter).toBe(84);
    expect(two.slotW).toBe(20);
    expect([two.stripeH, two.rowGap, two.stripesBottom]).toEqual([14, 3, 45]);
    expect(xOfSlot(two, 1)).toBe(104);
  });

  it('keeps the compact strip short and without a label gutter', () => {
    const l = stripLayout({ width: 360, rows: 2, compact: true, forecast: false });
    expect(l.gutter).toBe(0);
    expect(l.height).toBeLessThanOrEqual(44);
  });

  it('leaves a gap and room for the forecast window after the observed year', () => {
    const l = stripLayout({ width: 920, rows: 1, compact: false, forecast: true });
    expect(l.total).toBe(36 + GAP_SLOTS + FORECAST_SLOTS);
    expect(l.slotW).toBe(20);
    expect(xOfSlot(l, 36 + GAP_SLOTS)).toBe(740);
    expect(l.forecastFit).toBe('two');
    expect(stripLayout({ width: 300, rows: 1, compact: false, forecast: true }).forecastFit).toBe('above');
    expect(stripLayout({ width: 920, rows: 1, compact: true, forecast: true }).forecastFit).toBe('one');
  });

  it('names fewer months as the columns narrow, so no name runs into the next', () => {
    expect(stripLayout({ width: 720, rows: 1, compact: false, forecast: false }).monthStep).toBe(1);
    expect(stripLayout({ width: 300, rows: 1, compact: false, forecast: false }).monthStep).toBe(2);
    expect(stripLayout({ width: 720, rows: 1, compact: true, forecast: false }).monthStep).toBe(2);
  });

  it('has no width to share before it is measured', () => {
    const l = stripLayout({ width: 0, rows: 1, compact: false, forecast: false });
    expect(l.slotW).toBe(0);
  });
});

describe('slotAt', () => {
  const l = stripLayout({ width: 804, rows: 2, compact: false, forecast: true });

  it('finds the dekad under a point of the strip, past the label gutter', () => {
    expect(slotAt(l, 84)).toBe(0);
    expect(slotAt(l, 84 + l.slotW * 10.5)).toBe(10);
  });

  it('clamps to the observed year: the gutter and the forecast window select no date of their own', () => {
    expect(slotAt(l, 0)).toBe(0);
    expect(slotAt(l, 800)).toBe(35);
  });
});

describe('observationSlots', () => {
  it('marks the dekads that have an observation, and only those', () => {
    expect(observationSlots(['2026-01-01', '2026-01-11', '2026-02-21', '2026-10-21'])).toEqual([0, 1, 5, 29]);
  });

  it('never marks a date that is not the start of a dekad', () => {
    expect(observationSlots(['2026-01-05', '2026-03-11'])).toEqual([7]);
  });

  it('marks each dekad once, in order', () => {
    expect(observationSlots(['2026-03-11', '2026-01-01', '2026-03-11'])).toEqual([0, 7]);
  });
});
