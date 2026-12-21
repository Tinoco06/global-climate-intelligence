import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { es } from './es';
import { en } from './en';
import { glossary, notMeasured, spiClasses } from './glossary';
import { glossaryEn, notMeasuredEn, spiClassesEn } from './glossary.en';

/**
 * Owner decision (2026-12-19, "Solo lado a lado"): years are shown side by side only. No rank, record, "driest
 * since", difference, period mean or percentile between years. Nothing the reader can see may say otherwise.
 * (design 2026-12-17 §4.5; ADR-0015 amendment.)
 *
 * Owner decision 2026-12-19 (second): the engine's compendium (the band of the reference years and the count of years
 * at or below the subject year) is allowed; records, "driest since", worst year, ranking and percentile wording remain
 * banned. (ADR-0024.)
 */
const BANNED = [
  'más seco desde',
  'mas seco desde',
  'récord',
  'peor año',
  'ranking de años',
  'percentil',
  'driest since',
  'record low',
  'worst year',
  'percentile',
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function strings(o: unknown): string[] {
  if (typeof o === 'string') return [o];
  if (typeof o === 'function') return [String((o as (...a: string[]) => unknown)('X', 'Y', 'Z', 'W', 'V'))];
  if (o && typeof o === 'object') return Object.values(o).flatMap(strings);
  return [];
}

const found = (text: string) => BANNED.filter((b) => text.toLowerCase().includes(b));

describe('text guard: years are compared side by side, never ranked', () => {
  it('the Spanish and English dictionaries make no cross-year claim', () => {
    for (const s of [...strings(es), ...strings(en)]) expect(found(s), s).toEqual([]);
  });

  it('the glossary and the fixed statements make no cross-year claim', () => {
    const all = [glossary, glossaryEn, spiClasses, spiClassesEn, notMeasured, notMeasuredEn].flatMap(strings);
    expect(all.length).toBeGreaterThan(50);
    for (const s of all) expect(found(s), s).toEqual([]);
  });

  it('no source file the reader sees (interface, assistant, tools, charts) holds such a phrase', () => {
    const root = join(__dirname, '..');
    const files = walk(root).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.ts$/.test(f) && !f.includes('__fixtures__'));
    expect(files.length).toBeGreaterThan(80);
    const hits = files.flatMap((f) => found(readFileSync(f, 'utf8')).map((b) => `${f.replace(root, '')}: ${b}`));
    expect(hits).toEqual([]);
  });

  it('the guard itself catches the phrases it lists', () => {
    expect(found('Es el año más seco desde 1991')).toEqual(['más seco desde']);
    expect(found('A new RECORD LOW')).toEqual(['record low']);
    expect(found('Lluvia por año, lado a lado')).toEqual([]);
  });
});

/**
 * ENSO analog years (ADR-0025): the section is history, not a forecast. Nothing it says may predict 2027 or summarise the
 * episodes with an average. The Spanish and English strings of the section (and its glossary entry) must not carry
 * any of these phrases, whichever way their parameters are filled in.
 */
const ENSO_BANNED = ['será', 'se espera', 'pronóstico de 2027', 'probablemente', 'en promedio', 'promedio de los', 'will be', 'expected to', 'on average', 'forecast for 2027'];

/** Every string of a dictionary entry, with each function called with several argument sets (text, numbers, a single episode, none). */
function ensoStrings(o: unknown): string[] {
  if (typeof o === 'string') return [o];
  if (typeof o === 'function') {
    const f = o as (...a: unknown[]) => unknown;
    const sets: unknown[][] = [
      ['X', 'Y', 'Z', 'W', 'V'],
      [0, 'Y', 'Z'],
      [1, 'Y', 'Z'],
      [4, 'Y', 'Z'],
      ['X', 5, 'Z'],
    ];
    return sets.flatMap((a) => {
      try {
        const out = f(...a);
        return typeof out === 'string' ? [out] : [];
      } catch {
        return [];
      }
    });
  }
  if (o && typeof o === 'object') return Object.values(o).flatMap(ensoStrings);
  return [];
}
const foundEnso = (text: string) => ENSO_BANNED.filter((b) => text.toLowerCase().includes(b));

describe('text guard: the ENSO analog years section is history and predicts nothing', () => {
  const all = [es.enso, en.enso, glossary.ensoAnalogs, glossaryEn.ensoAnalogs].flatMap(ensoStrings);

  it('has strings to check in both languages, with the branches of its functions', () => {
    expect(all.length).toBeGreaterThan(50);
    expect(all).toContain('Años con un Niño parecido');
    expect(all).toContain('Years with a similar El Niño');
    expect(all).toContain('Ningún episodio de El Niño Y tuvo un pico de al menos Z.');
  });

  it('the Spanish and English strings of the section contain none of the banned phrases', () => {
    for (const s of all) expect(foundEnso(s), s).toEqual([]);
  });

  it('the files that draw the section hold none of them either', () => {
    const root = join(__dirname, '..');
    const files = ['views/EnsoAnalogs.tsx', 'domain/enso.ts', 'hooks/useEnso.ts'].map((f) => join(root, f));
    for (const f of files) expect(foundEnso(readFileSync(f, 'utf8')), f).toEqual([]);
  });

  it('the guard itself catches the phrases it lists', () => {
    expect(foundEnso('El año siguiente será seco')).toEqual(['será']);
    expect(foundEnso('Se espera menos lluvia')).toEqual(['se espera']);
    expect(foundEnso('La lluvia fue baja en promedio')).toEqual(['en promedio']);
    expect(foundEnso('It will be dry; expected to rain less')).toEqual(['will be', 'expected to']);
    expect(foundEnso('Historia, no pronóstico')).toEqual([]);
  });
});
