import { describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { GroundPrint } from './GroundPrint';

/** A map that prints its ground as MapLibre does: a piece keeps what was printed on it until someone lets go of it. */
function setup(...inView: string[]) {
  let pieces = inView;
  const prints = new Map<string, number>();
  const listeners = new Set<() => void>();
  const triggerRepaint = vi.fn();
  let fading = false;
  let seen: (number | undefined)[] = [];
  const ground = {
    tileManager: {
      getRenderableTiles: () => pieces.map((key) => ({ tileID: { key } })),
      releaseRTT: ({ key }: { key: string }) => prints.delete(key),
    },
  };
  const map = {
    terrain: ground as typeof ground | null,
    style: { hasTransitions: () => fading },
    on: (_: string, run: () => void) => listeners.add(run),
    off: (_: string, run: () => void) => listeners.delete(run),
    triggerRepaint,
  };
  return {
    map,
    print: new GroundPrint(map as unknown as maplibregl.Map),
    triggerRepaint,
    listening: () => listeners.size,
    show: (...next: string[]) => {
      pieces = next;
      for (const key of [...prints.keys()]) if (!next.includes(key)) prints.delete(key);
    },
    /** Draw a frame in which the paint has this value; returns how many pieces it had to print. */
    frame: (value: number, more: boolean): number => {
      fading = more;
      const missing = map.terrain ? pieces.filter((key) => !prints.has(key)) : [];
      for (const key of missing) prints.set(key, value);
      seen = pieces.map((key) => prints.get(key));
      for (const run of [...listeners]) run();
      return missing.length;
    },
    /** What the last frame showed on each piece. */
    printed: () => seen,
  };
}

const TEN = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

describe('GroundPrint', () => {
  it('prints the whole ground in every frame of a change that shows all over it', () => {
    const { print, frame, printed, listening } = setup('a', 'b', 'c', 'd', 'e');
    print.follow('whole');
    for (const value of [0, 0.2, 0.7, 0.9]) {
      frame(value, true);
      frame(value + 0.05, true);
      expect(printed()).toEqual(Array(5).fill(value + 0.05));
    }
    frame(1, false);
    expect(printed()).toEqual(Array(5).fill(1));
    expect(listening()).toBe(0);
  });

  it('prints a few pieces in every frame otherwise, those with the oldest print first', () => {
    const { print, frame, printed } = setup(...TEN);
    print.follow('in turns');
    frame(0, true);
    for (let i = 1; i <= 20; i++) {
      expect(frame(i, true)).toBe(3);
      expect(Math.min(...(printed() as number[]))).toBeGreaterThanOrEqual(i - 3); // all of them had their turn within four frames
    }
  });

  it('goes on after the end of the change until every piece shows how it ended, and then rests', () => {
    const { print, frame, printed, listening, triggerRepaint } = setup(...TEN);
    print.follow('in turns');
    frame(0, true);
    frame(0.5, true);
    frame(1, false);
    for (let i = 0; i < 10 && listening(); i++) {
      expect(triggerRepaint).toHaveBeenCalledTimes(i + 1); // the map would not draw by itself any more
      frame(1, false);
    }
    expect(printed()).toEqual(Array(10).fill(1));
    expect(listening()).toBe(0);
    const asked = triggerRepaint.mock.calls.length;
    expect(frame(1, false)).toBe(0);
    expect(triggerRepaint).toHaveBeenCalledTimes(asked);
  });

  it('keeps up when the camera brings in other pieces', () => {
    const { print, frame, printed, listening, show } = setup('a', 'b', 'c', 'd', 'e');
    print.follow('in turns');
    frame(0, true);
    frame(0.3, true);
    show('x', 'd', 'e', 'y', 'z', 'w');
    frame(0.6, true);
    frame(1, false);
    show('w', 'x', 'e', 'd', 'v');
    for (let i = 0; i < 10 && listening(); i++) frame(1, false);
    expect(printed()).toEqual(Array(5).fill(1));
  });

  it('leaves a change that takes no time to the map, which prints the ground again by itself', () => {
    const { print, frame, listening, triggerRepaint } = setup(...TEN);
    print.follow('in turns');
    frame(1, false);
    expect(frame(1, false)).toBe(0);
    expect(listening()).toBe(0);
    expect(triggerRepaint).not.toHaveBeenCalled();
  });

  it('serves a ground that is raised in the middle of the change', () => {
    const { print, frame, printed, listening, map } = setup('a', 'b');
    const ground = map.terrain;
    map.terrain = null;
    print.follow('in turns');
    frame(0, true);
    map.terrain = ground;
    frame(0.4, true);
    frame(1, false);
    for (let i = 0; i < 5 && listening(); i++) frame(1, false);
    expect(printed()).toEqual([1, 1]);
  });

  it('prints all of it while two changes run and one of them shows all over the ground', () => {
    const { print, frame, listening } = setup(...TEN);
    print.follow('in turns');
    print.follow('whole');
    print.follow('in turns');
    expect(listening()).toBe(1);
    frame(0, true);
    expect(frame(0.5, true)).toBe(10);
    frame(1, false);
    print.follow('in turns');
    frame(0, true);
    expect(frame(0.5, true)).toBe(3); // the next change starts afresh
  });
});
