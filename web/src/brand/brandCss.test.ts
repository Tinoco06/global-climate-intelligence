import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MARK_TIMING } from './markTiming';

const css = readFileSync(new URL('../styles/brand.css', import.meta.url), 'utf8');

describe('brand.css mirrors the mark rules', () => {
  it('uses the same timing as MARK_TIMING', () => {
    expect(css).toMatch(new RegExp(`--gci-draw:\\s*${MARK_TIMING.drawMs}ms`));
    expect(css).toMatch(new RegExp(`--gci-flight:\\s*${MARK_TIMING.flightMs}ms`));
    expect(css).toMatch(new RegExp(`--gci-pulse:\\s*${MARK_TIMING.pulseMs}ms`));
  });
  it('gives a view-transition name to the mark only', () => {
    const names = [...css.matchAll(/view-transition-name:\s*([\w-]+)/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names)).toEqual(new Set(['gci-mark']));
  });
});
