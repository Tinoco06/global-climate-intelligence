import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MARK_ARCS, MARK_BAR_PATH, MARK_DOT, arcPath } from './geometry';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('mark geometry (ADR-0022 §1)', () => {
  it('draws three arcs of radius 26, 19 and 12, open ±40° to the right of (32, 32)', () => {
    expect(MARK_ARCS.map((a) => [a.name, a.r])).toEqual([
      ['outer', 26],
      ['mid', 19],
      ['inner', 12],
    ]);
    expect(arcPath(26)).toBe('M51.92 15.29A26 26 0 1 0 51.92 48.71');
    expect(arcPath(19)).toBe('M46.55 19.79A19 19 0 1 0 46.55 44.21');
    expect(arcPath(12)).toBe('M41.19 24.29A12 12 0 1 0 41.19 39.71');
  });

  it('has the crossbar from x 34 to 48 and the point at (53, 32)', () => {
    expect(MARK_BAR_PATH).toBe('M34 32H48');
    expect(MARK_DOT).toEqual({ cx: 53, cy: 32, r: 2.6 });
  });

  it('the tab icon draws the same mark in both colour schemes', () => {
    const svg = read('../../public/favicon.svg');
    for (const a of MARK_ARCS) expect(svg).toContain(arcPath(a.r));
    expect(svg).toContain(MARK_BAR_PATH);
    expect(svg).toContain('prefers-color-scheme: dark');
    expect(svg).toContain('#036476');
    expect(svg).toContain('#62d3e6');
  });

  it('the page links the tab icon', () => {
    expect(read('../../index.html')).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />');
  });
});
