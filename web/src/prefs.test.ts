import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, PREFS_KEY, parsePrefs, readPrefs, serializePrefs, writePrefs } from './prefs';

describe('interface preferences', () => {
  it('defaults to the dark theme and Spanish', () => {
    expect(DEFAULT_PREFS).toEqual({ theme: 'dark', locale: 'es' });
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
  });

  it('ignores a stored motion choice: the animations are always on (ADR-0021)', () => {
    expect(parsePrefs('{"theme":"light","locale":"es","motion":"off"}')).toEqual({ theme: 'light', locale: 'es' });
    expect(serializePrefs({ theme: 'light', locale: 'es' })).not.toContain('motion');
  });

  it('round-trips valid preferences', () => {
    const p = { theme: 'light', locale: 'en' } as const;
    expect(parsePrefs(serializePrefs(p))).toEqual(p);
  });

  it('falls back field by field on unknown or malformed values', () => {
    expect(parsePrefs('{"theme":"neon","locale":"en"}')).toEqual({ theme: 'dark', locale: 'en' });
    expect(parsePrefs('{"theme":"light","locale":"fr"}')).toEqual({ theme: 'light', locale: 'es' });
    expect(parsePrefs('not json')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('[1,2]')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('null')).toEqual(DEFAULT_PREFS);
  });

  it('survives storage that is missing or throws', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(readPrefs(throwing)).toEqual(DEFAULT_PREFS);
    expect(writePrefs(throwing, DEFAULT_PREFS)).toBe(false);
    expect(writePrefs(null, DEFAULT_PREFS)).toBe(false);
  });

  it('writes under its own key', () => {
    const store = new Map<string, string>();
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(writePrefs(s, { theme: 'light', locale: 'es' })).toBe(true);
    expect(store.has(PREFS_KEY)).toBe(true);
    expect(readPrefs(s)).toEqual({ theme: 'light', locale: 'es' });
  });
});
