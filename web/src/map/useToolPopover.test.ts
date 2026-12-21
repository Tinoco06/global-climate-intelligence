import { describe, expect, it } from 'vitest';
import { placeBeside } from './useToolPopover';

describe('placeBeside', () => {
  it('puts the popover left of its orb, 8 px away, level with the orb', () => {
    expect(placeBeside({ left: 970, top: 220 }, { width: 300, height: 400 }, 900)).toEqual({ left: 662, top: 220 });
  });

  it('lifts a popover that would run past the bottom of the window', () => {
    expect(placeBeside({ left: 970, top: 600 }, { width: 300, height: 400 }, 900)).toEqual({ left: 662, top: 492 });
  });

  it('never crosses the left or the top edge of the window', () => {
    expect(placeBeside({ left: 100, top: 220 }, { width: 300, height: 1000 }, 900)).toEqual({ left: 8, top: 8 });
  });
});
