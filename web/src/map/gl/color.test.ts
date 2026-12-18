import { describe, expect, it } from 'vitest';
import { MAP_PALETTES } from '../palette';
import { colorStrip, parseColor } from './color';

describe('parseColor', () => {
  it('reads the two forms used by the map', () => {
    expect(parseColor('#ff8000')).toEqual([1, 128 / 255, 0, 1]);
    expect(parseColor('rgba(255, 0, 51, 0.5)')).toEqual([1, 0, 0.2, 0.5]);
    expect(parseColor('rgb(0, 0, 0)')).toEqual([0, 0, 0, 1]);
  });

  it('refuses anything else instead of drawing a wrong colour', () => {
    for (const bad of ['red', '#fff', 'rgba(1, 2)', 'rgba(a, b, c, d)', '']) expect(() => parseColor(bad)).toThrow();
  });

  it('reads every colour of both map palettes', () => {
    for (const palette of Object.values(MAP_PALETTES)) {
      for (const value of Object.values(palette)) if (typeof value === 'string') expect(() => parseColor(value)).not.toThrow();
    }
  });
});

describe('colorStrip', () => {
  it('keeps class colours byte for byte', () => {
    expect([...colorStrip(['#6a2810', '#e0dbcf'])]).toEqual([0x6a, 0x28, 0x10, 255, 0xe0, 0xdb, 0xcf, 255]);
  });
});
