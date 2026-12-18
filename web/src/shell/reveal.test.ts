import { describe, expect, it } from 'vitest';
import { inlineRest, type InlineSpan, type InlineView } from './reveal';

// a 390 px list with 16 px of scroll padding at the start and a 24 px fade at the end; four 90 px items, 20 px apart
const view = (scrollLeft: number): InlineView => ({ scrollLeft, from: 16, to: 366 });
const items = (scrollLeft: number): InlineSpan[] =>
  [0, 1, 2, 3].map((i) => ({ left: 16 + i * 110 - scrollLeft, right: 106 + i * 110 - scrollLeft }));

describe('inlineRest', () => {
  it('leaves an item that is already in view where it is', () => {
    expect(inlineRest(view(0), items(0), 0)).toBeNull();
    expect(inlineRest(view(0), items(0), 2)).toBeNull();
  });

  it('brings an item hidden past the end in by the shortest move that ends on a resting point', () => {
    // item 3 ends at 436 > 366: it needs at least 70 px; item 1 rests at 110, the first resting point that shows it
    const left = inlineRest(view(0), items(0), 3);
    expect(left).toBe(110);
    const after = items(left ?? 0)[3];
    expect(after?.left).toBeGreaterThanOrEqual(16);
    expect(after?.right).toBeLessThanOrEqual(366);
  });

  it('treats an item partly under the end fade as hidden', () => {
    // scrolled 66 px, item 3 ends at 370, 4 px into the fade
    expect(inlineRest(view(66), items(66), 3)).toBe(110);
  });

  it('rests an item hidden before the start at the start', () => {
    expect(inlineRest(view(220), items(220), 0)).toBe(0);
    expect(inlineRest(view(250), items(250), 1)).toBe(110);
  });

  it('ignores an index outside the list', () => {
    expect(inlineRest(view(0), items(0), 9)).toBeNull();
  });
});
