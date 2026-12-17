import { describe, expect, it } from 'vitest';
import { classColors, compareSources, mostLikely, outlookClass } from './outlook';

const p = (below: number | null, normal: number | null, above: number | null) => ({ below, normal, above, dominant: null });

describe('seasonal outlook classes', () => {
  it('needs 40 % for a clear tilt and bins the most likely scenario', () => {
    expect(outlookClass(p(36, 33, 31))).toBe(0);
    expect(outlookClass(p(40, 30, 30))).toBe(1);
    expect(outlookClass(p(55, 25, 20))).toBe(2);
    expect(outlookClass(p(20, 15, 65))).toBe(11);
    expect(outlookClass(p(0, 0, 100))).toBe(12);
    expect(outlookClass(p(10, 45, 45))).toBe(5); // tie: first scenario in order wins (below, normal, above)
  });
  it('treats missing probabilities as no forecast, never as zero', () => {
    expect(outlookClass(p(null, 30, 30))).toBe(-1);
    expect(mostLikely(undefined)).toEqual({ scenario: null, prob: null });
  });
  it('has a colour for every class', () => {
    expect(classColors('precip')).toHaveLength(13);
    expect(classColors('temp')).toHaveLength(13);
  });
});

describe('source comparison (never combined)', () => {
  it('reports agreement and the confidence gap without averaging', () => {
    expect(compareSources(p(43, 30, 27), p(53, 17, 29))).toEqual({ agree: true, scenario: 'below', gap: 10 });
  });
  it('computes the gap on the displayed whole percentages', () => {
    expect(compareSources(p(42.9, 29.7, 27.3), p(53.4, 17.4, 29.2)).gap).toBe(10);
  });
  it('reports disagreement', () => {
    expect(compareSources(p(45, 30, 25), p(20, 30, 50)).agree).toBe(false);
  });
  it('gives no verdict when a source has no clear tilt', () => {
    expect(compareSources(p(36, 33, 31), p(60, 20, 20)).agree).toBeNull();
  });
});
