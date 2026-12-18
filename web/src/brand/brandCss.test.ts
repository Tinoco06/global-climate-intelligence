import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARC_TURN } from './arcTurn';
import { MARK_ARCS } from './geometry';
import { MARK_TIMING } from './markTiming';

const css = readFileSync(new URL('../styles/brand.css', import.meta.url), 'utf8');

/** The body of a rule or an at-rule that opens with `head {`, up to its matching closing brace. */
function block(head: string): string {
  const open = css.indexOf(`${head} {`);
  expect(open, `${head} is missing from brand.css`).toBeGreaterThanOrEqual(0);
  const start = css.indexOf('{', open) + 1;
  let depth = 1;
  let at = start;
  while (depth > 0 && at < css.length) {
    if (css[at] === '{') depth += 1;
    if (css[at] === '}') depth -= 1;
    at += 1;
  }
  return css.slice(start, at - 1);
}

describe('brand.css mirrors the mark rules', () => {
  it('uses the same timing as MARK_TIMING', () => {
    expect(css).toMatch(new RegExp(`--gci-draw:\\s*${MARK_TIMING.drawMs}ms`));
    expect(css).toMatch(new RegExp(`--gci-flight:\\s*${MARK_TIMING.flightMs}ms`));
    expect(css).toMatch(new RegExp(`--gci-pulse:\\s*${MARK_TIMING.pulseMs}ms`));
  });
  it('turns each arc on the loading screen as ARC_TURN turns it in the top bar', () => {
    for (const { name } of MARK_ARCS) {
      const body = block(`.gci-arc--${name}`);
      const { turnMs, dir } = ARC_TURN[name];
      expect(body).toMatch(new RegExp(`--gci-turn:\\s*${turnMs}ms;`));
      expect(/--gci-turn-dir:\s*reverse;/.test(body)).toBe(dir === -1);
    }
  });
  it('gives a view-transition name to the mark only', () => {
    const names = [...css.matchAll(/view-transition-name:\s*([\w-]+)/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names)).toEqual(new Set(['gci-mark']));
  });
});

describe('the pulse keyframes', () => {
  it('keeps the a and b copies equal', () => {
    expect(block('@keyframes gci-drop-a')).toBe(block('@keyframes gci-drop-b'));
    expect(block('@keyframes gci-beat-once-a')).toBe(block('@keyframes gci-beat-once-b'));
  });
  it('starts and ends the drop wholly off the line, so no round cap shows as a dot', () => {
    const body = block('@keyframes gci-drop-a');
    const arrays = [...body.matchAll(/stroke-dasharray:\s*(\d+)\s+(\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(new Set(arrays.map(String)).size).toBe(1);
    const [dash = NaN, gap = NaN] = arrays[0] ?? [];
    const period = dash + gap;
    const offsets = [...body.matchAll(/stroke-dashoffset:\s*(-?\d+)/g)].map((m) => Number(m[1]));
    const first = offsets.at(0) ?? NaN;
    const last = offsets.at(-1) ?? NaN;
    // on the 100-unit line the dashes lie at [k * period - offset, k * period - offset + dash], for every whole k
    expect(first).toBeGreaterThan(dash); // the drop ends before the start of the line
    expect(first).toBeLessThan(period - 100); // and the next dash starts past its end
    expect(last).toBeLessThan(-100); // at the end the drop starts past the end of the line
    expect(last).toBeGreaterThan(dash - period); // and the dash before it ends before the start
  });
});
