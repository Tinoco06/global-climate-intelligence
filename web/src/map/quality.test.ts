import { describe, expect, it } from 'vitest';
import { FrameMeter, initialQuality, isSoftwareRenderer, lowerQuality, pixelRatio, quickestFrame, type Quality } from './quality';

/** Every level, from the best down. */
const steps = (): Quality[] => {
  const all = [initialQuality({})];
  while (all.at(-1)!.level !== 'low') all.push(lowerQuality(all.at(-1)!));
  return all;
};

describe('initialQuality', () => {
  it('starts high unless the device says it is small or has no graphics processor', () => {
    expect(initialQuality({}).level).toBe('high');
    expect(initialQuality({ cores: 12, memory: 8 }).level).toBe('high');
    expect(initialQuality({ cores: 4 }).level).toBe('medium');
    expect(initialQuality({ cores: 8, memory: 2 }).level).toBe('medium');
    expect(initialQuality({ cores: 32, software: true })).toMatchObject({ level: 'low', antialias: false });
  });
});

describe('lowerQuality', () => {
  it('gives up detail and sharpness first, and stops at the lowest level', () => {
    const all = steps();
    expect(all.map((q) => q.level)).toEqual(['high', 'medium', 'modest', 'low']);
    expect(all.map((q) => q.fineGround)).toEqual([true, false, false, false]);
    expect(lowerQuality(all[3]!)).toEqual(all[3]);
    // the canvas cannot change it once created
    expect(all.every((q) => q.antialias)).toBe(true);
  });

  it('skips a step that would not be enough where frames take more than twice too long', () => {
    const [high, , modest] = steps();
    expect(lowerQuality(high!, 1.9).level).toBe('medium');
    expect(lowerQuality(high!, 2.1).level).toBe('modest');
    expect(lowerQuality(modest!, 9).level).toBe('low');
  });
});

describe('pixelRatio', () => {
  it('lowers the pixels of a map in 3D on screens of any density, and draws a flat one sharp', () => {
    const at = (density: number) => steps().map((q) => pixelRatio(q, density));
    expect(at(1)).toEqual([1, 1, 0.75, 1]);
    expect(at(2)).toEqual([2, 1.5, 1, 1]);
    expect(at(3)).toEqual([2, 1.5, 1, 1]);
  });
});

describe('isSoftwareRenderer', () => {
  it('recognises drivers without a graphics processor', () => {
    expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)')).toBe(true);
    expect(isSoftwareRenderer('Mesa llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)')).toBe(false);
  });
});

describe('FrameMeter', () => {
  /** Frames of `ms` each for `total` ms of motion: the first verdict other than 0. */
  const move = (meter: FrameMeter, ms: number, total: number): number => {
    for (let t = 0; t < total; t += ms) {
      const excess = meter.add(ms);
      if (excess) return excess;
    }
    return 0;
  };
  const rest = (meter: FrameMeter, times: number[]): boolean => times.map((ms) => meter.rest(ms)).some(Boolean);
  /** A meter that has seen the browser draw 60 times a second at rest. */
  const rested = (): FrameMeter => {
    const meter = new FrameMeter();
    rest(meter, Array<number>(20).fill(16.7));
    return meter;
  };

  it('flags sustained slow motion only, and says how slow', () => {
    expect(move(rested(), 16, 10_000)).toBe(0);
    expect(move(rested(), 40, 1000)).toBe(0);
    expect(move(rested(), 40, 1300)).toBeCloseTo(40 / 26);
  });

  it('takes a browser it has not seen at rest for the slowest there is: 30 times a second is then no fault', () => {
    expect(move(new FrameMeter(), 33.3, 10_000)).toBe(0);
    expect(move(new FrameMeter(), 80, 2000)).toBeCloseTo(80 / 50);
  });

  it('adds up short movements: a slow device draws only a few frames in each', () => {
    const meter = rested();
    const flights = [1, 2, 3, 4].map(() => move(meter, 100, 400));
    expect(flights[0]).toBe(0);
    expect(Math.max(...flights)).toBeCloseTo(100 / 26);
  });

  it('wants to see several frames, however long each one takes', () => {
    const meter = new FrameMeter();
    expect(Array.from({ length: 8 }, () => meter.add(300)).findIndex(Boolean)).toBe(7);
  });

  it('ignores a few long frames and pauses', () => {
    const meter = new FrameMeter();
    for (let i = 0; i < 400; i++) expect(meter.add(i % 5 === 0 ? 60 : 12)).toBe(0);
    expect(move(new FrameMeter(), 5000, 1_000_000)).toBe(0);
  });

  it('does not take a browser that draws 30 times a second at rest for a slow device', () => {
    const meter = new FrameMeter();
    expect(rest(meter, Array<number>(20).fill(33.3))).toBe(true);
    expect(move(meter, 33.3, 5000)).toBe(0);
    expect(move(meter, 66.7, 5000)).toBeCloseTo(66.7 / 50, 1);
    // plugged in again: the shortest times count, whatever else the page did meanwhile
    rest(meter, Array.from({ length: 20 }, (_, i) => (i % 4 ? 50 : 16.7)));
    expect(move(meter, 33.3, 5000)).toBeCloseTo(33.3 / 26);
  });

  it('keeps the pace it knows when the map rests too briefly to tell', () => {
    const meter = new FrameMeter();
    rest(meter, Array<number>(20).fill(33.3));
    meter.add(33.3);
    expect(rest(meter, [8, 8, 8])).toBe(false);
    expect(move(meter, 33.3, 5000)).toBe(0);
  });
});

describe('quickestFrame', () => {
  /** Frames that take these times, the last one again and again. */
  const draw = (...times: number[]) => {
    let [now, drawn] = [0, 0];
    const ms = quickestFrame(
      () => {
        now += times[Math.min(drawn++, times.length - 1)]!;
      },
      () => now,
    );
    return { ms, drawn };
  };

  it('needs no more than one that is quick enough', () => {
    expect(draw(4)).toEqual({ ms: 4, drawn: 1 });
    expect(draw(35, 9, 4)).toEqual({ ms: 9, drawn: 2 });
  });

  it('gives a graphics card that was asleep the time to wake up', () => {
    expect(draw(60, 40, 30, 23).ms).toBe(23);
  });

  it('does not hold up a very slow device for long', () => {
    expect(draw(300)).toEqual({ ms: 300, drawn: 3 });
  });
});
