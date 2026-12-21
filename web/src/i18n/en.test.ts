import { describe, expect, it } from 'vitest';
import { es } from './es';
import { en } from './en';
import { glossary, spiClasses } from './glossary';
import { glossaryEn, notMeasuredEn, spiClassesEn } from './glossary.en';
import { LEGEND } from '../__fixtures__/tiny';
import { classLabel, intervalLabel } from '../domain/classes';

type Leaf = [string, 'string' | 'function'];

function leaves(o: unknown, prefix = ''): Leaf[] {
  if (typeof o === 'string') return [[prefix, 'string']];
  if (typeof o === 'function') return [[prefix, 'function']];
  return Object.entries(o as object).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

function values(o: unknown): unknown[] {
  if (typeof o === 'string' || typeof o === 'function') return [o];
  return Object.values(o as object).flatMap(values);
}

/** Every string a dictionary can show, with each function called on placeholder arguments. */
function rendered(o: unknown): string[] {
  return values(o).map((v) => (typeof v === 'function' ? String((v as (...a: string[]) => unknown)('X', 'Y', 'Z', 'W', 'V')) : String(v)));
}

describe('English dictionary (beta)', () => {
  it('has exactly the keys and kinds of the Spanish reference', () => {
    expect(leaves(en)).toEqual(leaves(es));
  });

  it('has no empty or broken strings', () => {
    for (const s of rendered(en)) {
      expect(s.trim().length).toBeGreaterThan(0);
      expect(s).not.toContain('undefined');
      expect(s).not.toContain('{fecha}');
    }
  });

  it('has a complete glossary and class names', () => {
    expect(Object.keys(glossaryEn).sort()).toEqual(Object.keys(glossary).sort());
    expect(Object.keys(spiClassesEn).sort()).toEqual(Object.keys(spiClasses).sort());
    for (const e of Object.values(glossaryEn)) {
      for (const k of ['plain', 'term', 'means', 'tells', 'limits'] as const) expect(e[k].trim().length).toBeGreaterThan(0);
    }
  });

  it('keeps the numbers of the interval labels and only swaps the connecting word', () => {
    expect(intervalLabel('−1.5 a −1', 'en')).toBe('−1.5 to −1');
    expect(intervalLabel('≤ −2', 'en')).toBe('≤ −2');
    expect(classLabel(LEGEND.classes[2]!, spiClassesEn, 'en')).toBe('Moderate deficit (−1.5 to −1)');
  });
});

describe('English scientific wording guard', () => {
  const TOPICS = /soil moisture|water availability|\blosses?\b|crop condition|state of (?:the )?crops/i;
  const NEGATION = /\bno\b|\bnot\b|\bwithout\b|\bnever\b|\bnor\b|\bonly\b/i;
  const all = [...rendered(en), ...rendered(glossaryEn), notMeasuredEn, ...Object.values(spiClassesEn)];

  it('mentions soil moisture, water availability, crop condition or losses only in negative statements', () => {
    expect(all.filter((s) => TOPICS.test(s) && !NEGATION.test(s))).toEqual([]);
  });

  it('never presents the indicator as a prediction', () => {
    expect(all.filter((s) => /\bpredicts?\b/i.test(s))).toEqual([]);
  });

  it('states the two sources are never merged', () => {
    expect(en.compare.separate).toBe('Two different sources, side by side. They are never merged.');
  });
});

describe('compendium sentences', () => {
  it('say none, one and several, each with the right singular or plural', () => {
    for (const d of [es, en]) {
      expect(d.history.positionNone(35, '1991–2025')).toContain('35');
      expect(d.history.positionSome(35, 12, '1991–2025')).toContain('12');
      expect(d.history.positionNoReference('1991–2025')).toContain('1991–2025');
    }
    expect(es.history.positionNone(35, '1991–2025')).toBe('Ninguno de los 35 años completos (1991–2025) tuvo una media igual o más baja en esa fecha.');
    expect(es.history.positionSome(35, 1, '1991–2025')).not.toContain('tuvieron');
    expect(es.history.positionSome(35, 1, '1991–2025')).toBe('De los 35 años completos (1991–2025), 1 tuvo una media igual o más baja en esa fecha:');
    expect(es.history.positionSome(35, 12, '1991–2025')).toBe('De los 35 años completos (1991–2025), 12 tuvieron una media igual o más baja en esa fecha:');
    expect(es.history.positionSome(1, 1, '2001')).toContain('Del único año completo');
  });
});
