import { describe, expect, it } from 'vitest';
import { es } from './es';
import { fillGlossary, glossary, notMeasured, spiClasses } from './glossary';
import { CATALOG, LEGEND } from '../__fixtures__/tiny';
import { className, classLabel } from '../domain/classes';
import { productPlain, productTerm, productText, syntheticPrefix } from '../domain/products';

function strings(o: unknown): string[] {
  if (typeof o === 'string') return [o];
  if (typeof o === 'function' || o === null || typeof o !== 'object') return [];
  return Object.values(o as object).flatMap(strings);
}

describe('glossary', () => {
  it('has every part non-empty for every entry', () => {
    for (const [id, e] of Object.entries(glossary)) {
      for (const k of ['plain', 'term', 'means', 'tells', 'limits'] as const) {
        expect(e[k].trim().length, `${id}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('covers the metrics shown in the app', () => {
    for (const id of ['spi3', 'chirps', 'era5', 'regionMean', 'shareDry', 'shareExtreme', 'validArea', 'cells', 'partial', 'historical']) {
      expect(id in glossary, id).toBe(true);
    }
  });

  it('names the seven legend classes by their catalog ids', () => {
    expect(Object.keys(spiClasses).sort()).toEqual(LEGEND.classes.map((c) => c.id).sort());
    for (const c of LEGEND.classes) {
      expect(className(c).length).toBeGreaterThan(0);
      // the numeric interval stays visible next to the plain name
      expect(classLabel(c)).toContain(c.label);
      expect(classLabel(c)).toContain(className(c));
    }
    expect(classLabel(LEGEND.classes[2]!)).toBe('Déficit moderado (−1.5 a −1)');
  });

  it('fills the {fecha} placeholder', () => {
    expect(fillGlossary(glossary.partial.plain, { fecha: '21 oct 2026' })).toBe('Datos disponibles hasta 21 oct 2026');
    expect(es.situation.partialChip('21 oct 2026', 'CHIRPS')).not.toContain('{');
  });

  it('keeps the fixed not-measured statement', () => {
    expect(notMeasured).toContain('mide solo la lluvia');
  });
});

describe('product naming', () => {
  it('gives a plain name first and keeps the technical name and the synthetic marker', () => {
    const catalog = CATALOG;
    expect(productPlain('spc03')).toBe('Satélites y estaciones');
    expect(productPlain('spa03')).toBe('Reconstrucción climática');
    expect(productTerm('spc03')).toBe('CHIRPS');
    expect(productTerm('spa03')).toBe('ERA5');
    const marker = syntheticPrefix(catalog, 'spc03');
    expect(productText(catalog, 'spc03')).toBe(`Satélites y estaciones (${marker}CHIRPS)`);
    if (catalog.products[0]?.short_name.startsWith('[SINTÉTICO]')) expect(marker).toBe('[SINTÉTICO] ');
  });
});

describe('scientific wording guard', () => {
  // Phrases that would claim the indicator measures something it does not.
  const TOPICS = /humedad del suelo|disponibilidad de agua|pérdida|estado de(?:l| los) cultivos|estado de cultivos/i;
  const NEGATION = /\bno\b|\bsin\b|solo mide lluvia|nunca|\bni\b/i;
  const all = [...strings(es), ...strings(glossary), notMeasured, ...Object.values(spiClasses)];

  it('mentions soil moisture, water availability, crop state or losses only in explicit negative statements', () => {
    const offenders = all.filter((t) => TOPICS.test(t) && !NEGATION.test(t));
    expect(offenders).toEqual([]);
  });

  it('never presents the indicator as a forecast', () => {
    const offenders = all.filter((t) => /\bpredice\b|\bpronostica\b/i.test(t));
    expect(offenders).toEqual([]);
  });

  it('states the two sources are never combined', () => {
    expect(es.compare.separate).toBe('Dos fuentes distintas, una al lado de la otra. Nunca se mezclan.');
  });
});
