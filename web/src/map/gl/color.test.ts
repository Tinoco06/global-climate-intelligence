import { describe, expect, it } from 'vitest';
import { MAP_PALETTES } from '../palette';
import { colorStrip, mixColor, parseColor, premultiplied } from './color';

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

describe('mixColor', () => {
  it('goes from one colour to another, opacity included', () => {
    const [from, to] = [parseColor('rgba(0, 51, 102, 0)'), parseColor('#ffffff')];
    expect(mixColor(from, to, 0)).toEqual(from);
    expect(mixColor(from, to, 0.5)).toEqual([0.5, 0.6, 0.7, 0.5]);
    expect(mixColor(from, to, 1)).toEqual(to);
  });
});

describe('premultiplied', () => {
  it('weighs a colour by its opacity, and by how strongly it is wanted', () => {
    expect(premultiplied([1, 0.5, 0, 0.5])).toEqual([0.5, 0.25, 0, 0.5]);
    expect(premultiplied([1, 0.5, 0, 0.5], 0.5)).toEqual([0.25, 0.125, 0, 0.25]);
  });
});

describe('colorStrip', () => {
  it('keeps class colours byte for byte', () => {
    expect([...colorStrip(['#6a2810', '#e0dbcf'])]).toEqual([0x6a, 0x28, 0x10, 255, 0xe0, 0xdb, 0xcf, 255]);
  });
});
