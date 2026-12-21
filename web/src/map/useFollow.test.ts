import { describe, expect, it } from 'vitest';
import { besidePointer } from './useFollow';

const CLEAR = { left: 100, top: 60, right: 900, bottom: 600 };
const OPEN = { clear: CLEAR, avoid: [] };

describe('besidePointer', () => {
  it('stands to the lower right of the pointer when there is room', () => {
    expect(besidePointer({ x: 300, y: 200 }, 240, 150, OPEN)).toEqual({ x: 318, y: 218 });
  });

  it('changes side near the edge of the clear area, and never leaves it', () => {
    expect(besidePointer({ x: 880, y: 590 }, 240, 150, OPEN)).toEqual({ x: 622, y: 422 });
    expect(besidePointer({ x: 120, y: 80 }, 2000, 2000, OPEN)).toEqual({ x: 100, y: 60 });
  });

  it('does not cover the legend or the tools: it takes the first side that leaves them free', () => {
    const legend = { left: 500, top: 300, right: 800, bottom: 560 };
    expect(besidePointer({ x: 450, y: 250 }, 240, 150, { clear: CLEAR, avoid: [legend] })).toEqual({ x: 192, y: 268 });
    // nowhere free: the usual side, still inside the clear area
    expect(besidePointer({ x: 450, y: 250 }, 240, 150, { clear: CLEAR, avoid: [CLEAR] })).toEqual({ x: 468, y: 268 });
  });

  it('when every side covers some chrome, takes the side that covers least', () => {
    const legendAndTools = { left: 400, top: 250, right: 900, bottom: 600 };
    const readoutStrip = { left: 100, top: 60, right: 900, bottom: 100 };
    // lower right is hidden completely; the upper sides lose only an 18 px strip
    expect(besidePointer({ x: 450, y: 250 }, 240, 150, { clear: CLEAR, avoid: [legendAndTools, readoutStrip] })).toEqual({ x: 468, y: 82 });
  });
});
