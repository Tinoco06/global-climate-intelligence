import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_MAP_OPTIONS, MAP_OPTIONS_KEY, MIN_OPACITY, parseMapOptions, readMapOptions, writeMapOptions } from './options';

describe('map options', () => {
  it('opens with the defaults when nothing, or nothing valid, was kept', () => {
    for (const raw of [null, '', 'not json', 'null', '3', '[]']) expect(parseMapOptions(raw)).toEqual(DEFAULT_MAP_OPTIONS);
  });

  it('keeps valid choices and replaces each invalid one by its default', () => {
    const raw = JSON.stringify({ opacity: 0.01, labels: false, graticule: 'yes', render: 'native', interp: 'nearest', relief: false });
    expect(parseMapOptions(raw)).toEqual({ ...DEFAULT_MAP_OPTIONS, opacity: MIN_OPACITY, labels: false, render: 'native', relief: false });
    expect(parseMapOptions(JSON.stringify({ opacity: 7 })).opacity).toBe(1);
    expect(parseMapOptions('{"opacity":null}').opacity).toBe(DEFAULT_MAP_OPTIONS.opacity);
  });

  it('opens in the 3D terrain view unless the reader chose the flat scientific view', () => {
    expect(DEFAULT_MAP_OPTIONS.view3d).toBe(true);
    // kept before the 3D view became the default: those choices stay, the view takes the default
    expect(parseMapOptions('{"render":"native"}')).toEqual({ ...DEFAULT_MAP_OPTIONS, render: 'native' });
    expect(parseMapOptions('{"view3d":"no"}').view3d).toBe(true);
  });

  it('remembers the chosen view with the other choices', () => {
    const setItem = vi.fn();
    writeMapOptions({ getItem: () => null, setItem }, { ...DEFAULT_MAP_OPTIONS, view3d: false, render: 'native' });
    const [key, raw] = setItem.mock.calls[0] as [string, string];
    expect(key).toBe(MAP_OPTIONS_KEY);
    expect(parseMapOptions(raw)).toEqual({ ...DEFAULT_MAP_OPTIONS, view3d: false, render: 'native' });
  });

  it('works without storage', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readMapOptions(blocked)).toEqual(DEFAULT_MAP_OPTIONS);
    expect(readMapOptions(undefined)).toEqual(DEFAULT_MAP_OPTIONS);
    expect(() => writeMapOptions(blocked, DEFAULT_MAP_OPTIONS)).not.toThrow();
  });
});
