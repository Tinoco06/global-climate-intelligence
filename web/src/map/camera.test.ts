import { describe, expect, it } from 'vitest';
import { avoidRects, measurePadding } from './camera';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The parts of an element that the camera helpers read. */
interface FakeElement {
  dataset: Record<string, string>;
  getBoundingClientRect: () => Box;
  querySelectorAll: (selector: string) => FakeElement[];
}

function fake(box: Box, dataset: Record<string, string> = {}, children: FakeElement[] = []): FakeElement {
  return {
    dataset,
    getBoundingClientRect: () => box,
    querySelectorAll: (selector) => {
      const attr = /^\[data-([a-z]+)\]$/.exec(selector)?.[1];
      return attr ? children.filter((c) => attr in c.dataset) : [];
    },
  };
}

const asElement = (el: FakeElement | null): HTMLElement | null => el as unknown as HTMLElement | null;

describe('measurePadding', () => {
  const map = fake({ left: 0, top: 0, right: 1000, bottom: 800 });

  it('keeps the camera clear of every element marked data-obstruct, plus a margin', () => {
    const chrome = fake({ left: 0, top: 0, right: 1000, bottom: 800 }, {}, [
      fake({ left: 0, top: 0, right: 1000, bottom: 100 }, { obstruct: 'top' }),
      fake({ left: 0, top: 100, right: 300, bottom: 800 }, { obstruct: 'left' }),
      fake({ left: 900, top: 300, right: 1000, bottom: 400 }, { avoid: '' }),
    ]);
    expect(measurePadding(asElement(map)!, [asElement(chrome)])).toEqual({ top: 120, bottom: 20, left: 320, right: 20 });
  });

  it('ignores missing roots and unknown sides', () => {
    const chrome = fake({ left: 0, top: 0, right: 1000, bottom: 800 }, {}, [
      fake({ left: 0, top: 0, right: 1000, bottom: 300 }, { obstruct: 'middle' }),
    ]);
    expect(measurePadding(asElement(map)!, [null, asElement(chrome)])).toEqual({ top: 20, bottom: 20, left: 20, right: 20 });
  });
});

describe('avoidRects', () => {
  it('returns the data-avoid elements in container pixels', () => {
    const map = fake({ left: 100, top: 50, right: 1100, bottom: 850 });
    const chrome = fake({ left: 0, top: 0, right: 1200, bottom: 900 }, {}, [
      fake({ left: 120, top: 700, right: 400, bottom: 840 }, { avoid: '' }),
      fake({ left: 0, top: 0, right: 1200, bottom: 60 }, { obstruct: 'top' }),
    ]);
    const stage = fake({ left: 100, top: 50, right: 1100, bottom: 850 }, {}, [
      fake({ left: 1000, top: 100, right: 1090, bottom: 300 }, { avoid: 'right' }),
    ]);
    expect(avoidRects(asElement(map)!, [asElement(chrome), null, asElement(stage)])).toEqual([
      { left: 20, top: 650, right: 300, bottom: 790 },
      { left: 900, top: 50, right: 990, bottom: 250 },
    ]);
  });

  it('has nothing to avoid without chrome', () => {
    expect(avoidRects(asElement(fake({ left: 0, top: 0, right: 10, bottom: 10 }))!, [null])).toEqual([]);
  });
});
