import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialQuality, type Quality } from './quality';
import { QualityWatch } from './QualityWatch';

let queue: FrameRequestCallback[] = [];
let clock = 0;
/** Let `n` frames go by, `ms` apart. */
const frames = (n: number, ms: number) => {
  for (let i = 0; i < n; i++) {
    clock += ms;
    for (const run of queue.splice(0)) run(clock);
  }
};

beforeEach(() => {
  queue = [];
  clock = 0;
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => queue.push(run));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  let quality: Quality = initialQuality({});
  let moving = false;
  const lowered: string[] = [];
  const watch = new QualityWatch(
    () => moving,
    () => quality,
    (next) => {
      quality = next;
      lowered.push(next.level);
    },
  );
  const move = (n: number, ms: number) => {
    moving = true;
    watch.watch();
    frames(n, ms);
  };
  return {
    watch,
    lowered,
    move,
    stop: () => {
      moving = false;
    },
  };
}

describe('QualityWatch', () => {
  it('leaves a device alone that keeps up', () => {
    const { move, lowered } = setup();
    move(500, 16.7);
    expect(lowered).toEqual([]);
  });

  it('asks for less while the map still moves, and gives up the 3D view only once it has stopped', () => {
    const { watch, move, stop, lowered } = setup();
    watch.watch();
    frames(30, 16.7);
    move(35, 40);
    expect(lowered).toEqual(['medium']);
    move(100, 40);
    expect(lowered).toEqual(['medium', 'modest']);
    stop();
    frames(1, 40);
    expect(lowered).toEqual(['medium', 'modest', 'low']);
  });

  it('counts every frame once, however many movements begin meanwhile', () => {
    const { move } = setup();
    move(3, 16);
    move(3, 16);
    expect(queue.length).toBe(1);
  });

  it('looks on for a moment at rest, to learn how fast the browser draws at all, and then goes to sleep', () => {
    const { move, stop, lowered } = setup();
    move(200, 33.3); // some browsers never draw more often than this
    expect(lowered).toEqual([]);
    stop();
    frames(40, 16.7); // this one does
    expect(queue.length).toBe(0);
    move(40, 33.3);
    expect(lowered).toEqual(['medium']);
  });

  it('has nothing more to watch at the lowest level, or once it is over', () => {
    const { move, stop, lowered } = setup();
    move(200, 100);
    stop();
    frames(40, 16);
    expect(lowered.at(-1)).toBe('low');
    move(1, 16);
    expect(queue.length).toBe(0);
    const other = setup();
    other.move(3, 16);
    other.watch.end();
    frames(1, 16);
    expect(queue.length).toBe(0);
  });

  it('finds the right level before the map is seen, by drawing it against the clock', () => {
    const { watch, lowered } = setup();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    // 3 times too slow at first, still too slow after one step, fast enough when flat
    const cost = () => ({ modest: 30, low: 5 })[lowered.at(-1) ?? ''] ?? 60;
    watch.preview(() => {
      now += cost();
    });
    expect(lowered).toEqual(['modest', 'low']);
    vi.restoreAllMocks();
  });
});
