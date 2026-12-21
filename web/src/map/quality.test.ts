import { describe, expect, it } from 'vitest';
import { FrameMeter, initialQuality, isSoftwareRenderer, lowerQuality } from './quality';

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
  it('steps down to one pixel per pixel and stops there', () => {
    const medium = lowerQuality(initialQuality({}));
    const low = lowerQuality(medium);
    expect([medium.maxPixelRatio, low.maxPixelRatio, lowerQuality(low).maxPixelRatio]).toEqual([1.5, 1, 1]);
    // the canvas cannot change it once created
    expect(low.antialias).toBe(true);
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
  const run = (meter: FrameMeter, ms: number, n: number) => Array.from({ length: n }, () => meter.add(ms)).some(Boolean);

  it('flags sustained slow motion only', () => {
    expect(run(new FrameMeter(), 16, 300)).toBe(false);
    expect(run(new FrameMeter(), 40, 44)).toBe(false);
    expect(run(new FrameMeter(), 40, 45)).toBe(true);
  });

  it('ignores a few long frames and pauses', () => {
    const meter = new FrameMeter();
    for (let i = 0; i < 400; i++) expect(meter.add(i % 5 === 0 ? 60 : 12)).toBe(false);
    expect(run(new FrameMeter(), 5000, 200)).toBe(false);
  });
});
