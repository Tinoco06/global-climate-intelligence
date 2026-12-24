import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REVEAL_FEATHER_DEG } from './gl/shaders';
import { mapAtRest, openingCenter, openingRadius } from './opening';

describe('opening disc', () => {
  const box: [number, number, number, number] = [-89, 13, -83, 17];

  it('starts at the centre of the country', () => {
    expect(openingCenter(box)).toEqual([-86, 15]);
  });

  it('ends past the farthest corner, soft edge included, so no cell stays hidden', () => {
    const [cx, cy] = openingCenter(box);
    for (const [x, y] of [[-89, 13], [-83, 17], [-89, 17], [-83, 13]] as const) {
      expect(openingRadius(box) - REVEAL_FEATHER_DEG).toBeGreaterThanOrEqual(Math.hypot(x - cx, y - cy) - 1e-12);
    }
  });
});

describe('mapAtRest', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A map that comes to rest when the test says so. */
  function setup(parts: readonly Promise<unknown>[]) {
    let rest: (() => void) | null = null;
    const map = {
      once: (_: 'idle', run: () => void) => {
        rest = run;
      },
      triggerRepaint: vi.fn(),
    };
    const done = vi.fn();
    void mapAtRest(map, parts, 4000).then(done);
    return { map, done, settle: () => rest?.(), waiting: () => rest !== null };
  }

  it('waits for every part, then for the map to have drawn them', async () => {
    let bring = (): void => undefined;
    const part = new Promise<void>((resolve) => (bring = resolve));
    const { map, done, settle, waiting } = setup([Promise.resolve(), part]);
    await vi.advanceTimersByTimeAsync(500);
    expect(waiting()).toBe(false); // the map may rest now, but it does not hold everything yet
    bring();
    await vi.advanceTimersByTimeAsync(1);
    expect(waiting()).toBe(true);
    expect(map.triggerRepaint).toHaveBeenCalledOnce(); // a map already at rest says so again
    expect(done).not.toHaveBeenCalled();
    settle();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledOnce();
  });

  it('goes on without a part that could not be loaded', async () => {
    const { done, settle } = setup([Promise.reject(new Error('no network'))]);
    await vi.advanceTimersByTimeAsync(1);
    settle();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledOnce();
  });

  it('does not keep the reader waiting for a slow device or network', async () => {
    const { done } = setup([new Promise(() => undefined)]);
    await vi.advanceTimersByTimeAsync(3999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(done).toHaveBeenCalledOnce();
  });
});
