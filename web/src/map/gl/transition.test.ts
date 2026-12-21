import { describe, expect, it } from 'vitest';
import { Eased, FieldTransition, type TransitionTiming } from './transition';

const T: TransitionTiming = { fade: 200, out: 100, in: 300 };
const weights = (f: FieldTransition) => f.state().slots.reduce((a, s) => a + s.weight, 0);

function settled(field = 'spc03', layer = 0): FieldTransition {
  const f = new FieldTransition();
  f.show({ field, layer }, 0, T);
  f.update(1000);
  return f;
}

describe('FieldTransition', () => {
  it('brings the first dataset in from nothing', () => {
    const f = new FieldTransition();
    f.show({ field: 'spc03', layer: 4 }, 0, T);
    expect(f.state()).toMatchObject({ field: 'spc03', presence: 0 });
    expect(f.update(150)).toBe(true);
    expect(f.state().presence).toBeCloseTo(0.5, 5);
    expect(f.update(300)).toBe(false);
    expect(f.state()).toEqual({ field: 'spc03', slots: [{ layer: 4, weight: 1 }], presence: 1 });
  });

  it('cross-fades two dates of one dataset without dimming it', () => {
    const f = settled();
    f.show({ field: 'spc03', layer: 1 }, 1000, T);
    f.update(1100);
    const s = f.state();
    expect(s.presence).toBe(1);
    expect(s.slots.map((x) => x.layer)).toEqual([0, 1]);
    expect(s.slots[1]!.weight).toBeCloseTo(0.5, 5);
    expect(weights(f)).toBeCloseTo(1, 9);
    expect(f.update(1200)).toBe(false);
    expect(f.state().slots).toEqual([{ layer: 1, weight: 1 }]);
  });

  it('keeps full weight and never jumps while scrubbing faster than the fade', () => {
    const f = settled();
    let now = 1000;
    for (let d = 1; d <= 12; d++) {
      f.show({ field: 'spc03', layer: d }, now, T);
      now += 40;
      f.update(now);
      expect(weights(f)).toBeCloseTo(1, 9);
      expect(f.state().slots.length).toBeLessThanOrEqual(3);
    }
    f.update(now + 500);
    expect(f.state().slots).toEqual([{ layer: 12, weight: 1 }]);
  });

  it('never shows two datasets at once: the first leaves before the second appears', () => {
    const f = settled('spc03', 3);
    f.show({ field: 'spa03', layer: 7 }, 1000, T);
    expect(f.goal).toEqual({ field: 'spa03', layer: 7 });
    let changed = false;
    for (let now = 1000; now <= 1500; now += 5) {
      f.update(now);
      const s = f.state();
      expect(s.slots).toHaveLength(1);
      if (!changed && s.field === 'spa03') {
        changed = true;
        expect(s.presence).toBeLessThan(0.02);
      }
    }
    expect(f.state()).toEqual({ field: 'spa03', slots: [{ layer: 7, weight: 1 }], presence: 1 });
  });

  it('honours the last request when the reader changes their mind mid-way', () => {
    const f = settled('spc03', 3);
    f.show({ field: 'spa03', layer: 7 }, 1000, T);
    f.update(1050);
    const before = f.state().presence;
    f.show({ field: 'spc03', layer: 3 }, 1050, T);
    expect(f.state().presence).toBeCloseTo(before, 5);
    f.update(2000);
    expect(f.state()).toEqual({ field: 'spc03', slots: [{ layer: 3, weight: 1 }], presence: 1 });

    f.show({ field: 'spa03', layer: 1 }, 2000, T);
    f.show({ field: 'spa03', layer: 2 }, 2020, T);
    f.update(2110);
    f.update(3000);
    expect(f.state()).toEqual({ field: 'spa03', slots: [{ layer: 2, weight: 1 }], presence: 1 });
  });

  it('changes at once when motion is off', () => {
    const none = { fade: 0, out: 0, in: 0 };
    const f = new FieldTransition();
    f.show({ field: 'spc03', layer: 0 }, 0, none);
    expect(f.state().presence).toBe(1);
    f.show({ field: 'spc03', layer: 5 }, 0, none);
    expect(f.state().slots).toEqual([{ layer: 5, weight: 1 }]);
    f.show({ field: 'spa03', layer: 2 }, 0, none);
    expect(f.state()).toEqual({ field: 'spa03', slots: [{ layer: 2, weight: 1 }], presence: 1 });
  });

  it('can leave the map empty', () => {
    const f = settled();
    f.show(null, 1000, T);
    f.update(2000);
    expect(f.state()).toEqual({ field: null, slots: [], presence: 0 });
    expect(f.goal).toBeNull();
  });
});

describe('Eased', () => {
  it('lands exactly on its target and can be redirected', () => {
    const e = new Eased(0);
    e.set(1, 0, 100);
    expect(e.update(50)).toBe(true);
    expect(e.value).toBeCloseTo(0.5, 9);
    e.set(0, 50, 100);
    expect(e.value).toBeCloseTo(0.5, 9);
    expect(e.update(150)).toBe(false);
    expect(e.value).toBe(0);
    e.set(0.7, 200, 0);
    expect(e.value).toBe(0.7);
  });

  it('can end its motion at once, on the target it was going to', () => {
    const e = new Eased(0);
    e.set(1, 0, 1000);
    expect(e.update(250)).toBe(true);
    e.finish();
    expect(e.value).toBe(1);
    expect(e.update(300)).toBe(false);
    expect(e.value).toBe(1);
  });
});
