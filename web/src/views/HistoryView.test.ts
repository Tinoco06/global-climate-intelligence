import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CATALOG_V22, buildManifestV2, compendiumFile, rawFilesV2, tinyBase, tinyBaseWithCompendium, tinyYear } from '../__fixtures__/tiny';
import { YearStore } from '../data/years';
import { yearView } from '../domain/yearView';
import { I18nProvider } from '../i18n';
import type { Locale } from '../i18n/locale';
import type { CatalogV2, ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import { HistoryView } from './HistoryView';

// the charts draw once their frame has a width; the server render has no layout, so give them one
vi.mock('../hooks/useElementWidth', () => ({ useElementWidth: () => [{ current: null }, 640] }));

async function setup(year: number, date: string, product: ProductId = 'spc03', locale: Locale = 'es', seedYears = [2025, 2026], initialYears?: number[]) {
  const base = await tinyBase();
  const manifest = await buildManifestV2(rawFilesV2());
  const store = new YearStore(manifest, { base: '/data/', fetchFn: async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }), cellCounts: { spc03: 2, spa03: 2 } });
  for (const y of seedYears) {
    const d = await tinyYear(y);
    for (const p of PRODUCT_IDS) store.seed({ product: p, year: y, stats: d.stats[p], values: d.values[p], verified: {} });
  }
  const pkg = yearView(base, await tinyYear(year));
  const sel = { product, region: 'HN', date };
  const html = renderToStaticMarkup(
    createElement(I18nProvider, {
      locale,
      children: createElement(HistoryView, { pkg, sel, store, onPick: () => {}, onFatal: () => {}, ...(initialYears ? { initialYears } : {}), onDate: () => {}, onRegion: () => {}, onProduct: () => {}, onView: () => {} }),
    }),
  );
  return html;
}

describe('HistoryView', () => {
  it('draws the matrix: legend with five plain bins, hatched dates without data, years newest first, keyboard help', async () => {
    const out = await setup(2026, '2026-01-21');
    expect(out).toContain('% del territorio con lluvia claramente por debajo de lo habitual');
    for (const b of ['0–20 %', '20–40 %', '40–60 %', '60–80 %', '80–100 %']) expect(out).toContain(b);
    expect(out).toContain('Fecha sin datos en la fuente');
    expect(out).toContain('role="application"');
    expect(out).toContain('tabindex="0"');
    expect(out).toContain('aria-describedby=');
    expect(out).toContain('las flechas mueven entre celdas');
    expect(out.indexOf('>2026</text>')).toBeLessThan(out.indexOf('>2025</text>'));
    // HN's share is 0.2 (bin 20–40 %) in every loaded dekad; 2026 after its last dekad is hatched, not coloured
    expect(out).toContain('hist-c hist-c1');
    expect(out).not.toContain('hist-c hist-c0');
    expect(out).toMatch(/fill="url\(#[^)]*-h\)"/);
    expect(out).toContain('hist-sel');
    expect(out).toContain('2 años cargados');
  });

  it('has the table alternative collapsed (a closed details), with the year and its dekads', async () => {
    const out = await setup(2026, '2026-01-21');
    expect(out).toMatch(/<details class="disclosure chart-table"><summary>Ver como tabla<\/summary>/);
    expect(out).not.toMatch(/<details[^>]*open/);
    expect(out).toContain('Territorio con lluvia claramente por debajo de lo habitual por año y periodo de 10 días');
    expect(out).toContain('1 ene');
  });

  it('shows a year still on its way as a faint row, never as values', async () => {
    const out = await setup(2026, '2026-01-21', 'spc03', 'es', [2026]);
    expect(out).toContain('hist-pending');
    expect(out).toContain('Cargando los años: 1 de 2');
  });

  it('draws the curves of the selected year and the previous one, in a fixed colour order, named at their ends', async () => {
    const out = await setup(2026, '2026-01-21');
    expect(out).toContain('chart-line chart-line-y1');
    expect(out).toContain('chart-line chart-line-y2');
    expect(out).not.toContain('chart-line-y3');
    expect(out).toMatch(/years-name">2026</);
    expect(out).toMatch(/years-name">2025</);
    expect(out).toContain('chart-key chart-key-y1');
    expect(out).not.toContain('chart-line-other');
    // chips with a way to remove each year, and one to add
    expect(out).toContain('aria-label="Quitar 2026"');
    expect(out).toContain('Añadir un año');
    expect(out).toContain('Años en las curvas y en la comparación');
  });

  it('shows the same dekad of the shown year and the other chosen years side by side, with no difference or order', async () => {
    const out = await setup(2026, '2026-01-21');
    expect(out).toContain('Misma fecha en otros años');
    expect(out).toContain('21 ene 2026');
    expect(out).toContain('21 ene 2025');
    expect(out).toContain('año mostrado');
    for (const row of ['Promedio regional del indicador', 'Territorio con indicador de −1 o menos', 'Territorio con indicador de −2 o menos', 'Territorio con datos', 'Celdas completas equivalentes']) expect(out).toContain(row);
    expect(out).toContain('20 %'); // HN: share ≤ −1
    expect(out).toContain('40'); // full cell equivalents of HN
    expect(out).not.toMatch(/diferencia:|mejor|peor|más seco/i);
  });

  it('a year without that dekad says so and does not take another date', async () => {
    // 2025 shown on 21 Jul; 2026 has no July
    const out = await setup(2025, '2025-07-21', 'spc03', 'es', [2025, 2026], [2025, 2026]);
    expect(out).toContain('Sin dato para esta fecha');
    expect(out).toContain('21 jul 2025');
    expect(out).not.toContain('jul 2026');
  });

  it('puts the plain note and the data package texts that bear on reading years together', async () => {
    const out = await setup(2026, '2026-01-21');
    expect(out).toContain('GCI no calcula estadísticas entre años');
    expect(out).toContain('1991–2020');
    expect(out).toContain('No se calculan estadísticas entre años.'); // the fixture's no_cross_year_statistics limitation
    expect(out).not.toContain('Solo 2026'); // other limitations are not repeated here
  });

  it('speaks English', async () => {
    const out = await setup(2026, '2026-01-21', 'spc03', 'en');
    expect(out).toContain('% of the territory with rain clearly below usual');
    expect(out).toContain('Same date in other years');
    expect(out).toContain('GCI does not compute statistics between years');
    expect(out).toContain('Remove 2026');
  });

  it('follows the other source', async () => {
    const out = await setup(2026, '2026-02-01', 'spa03');
    expect(out).toContain('ERA5');
    expect(out).toContain('1 feb 2026'); // ERA5 has 1 Feb 2026
  });
});

interface CompOpts {
  date?: string;
  year?: number;
  product?: ProductId;
  locale?: Locale;
  region?: string;
  initialYears?: number[];
  /** the compendium file has not arrived yet */
  noFile?: boolean;
  /** a catalog without (or with another) compendium section */
  compendium?: CatalogV2['compendium'] | 'absent';
}

/** The History view over a 2.2 package, with the compendium of each product already in the store (as after loading). */
async function setupComp(o: CompOpts = {}): Promise<string> {
  const base = o.compendium === 'absent' ? await tinyBase() : await tinyBaseWithCompendium();
  if (o.compendium && o.compendium !== 'absent') base.catalog = { ...CATALOG_V22, compendium: o.compendium };
  const manifest = await buildManifestV2(rawFilesV2());
  const store = new YearStore(manifest, { base: '/data/', fetchFn: async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }), cellCounts: { spc03: 2, spa03: 2 } });
  for (const y of [2025, 2026]) {
    const d = await tinyYear(y);
    for (const p of PRODUCT_IDS) store.seed({ product: p, year: y, stats: d.stats[p], values: d.values[p], verified: {} });
  }
  if (!o.noFile) for (const p of PRODUCT_IDS) store.seedCompendium(compendiumFile(p));
  const pkg = yearView(base, await tinyYear(o.year ?? 2026));
  const sel = { product: o.product ?? 'spc03', region: o.region ?? 'HN', date: o.date ?? '2026-01-21' };
  return renderToStaticMarkup(
    createElement(I18nProvider, {
      locale: o.locale ?? 'es',
      children: createElement(HistoryView, { pkg, sel, store, onPick: () => {}, onFatal: () => {}, ...(o.initialYears ? { initialYears: o.initialYears } : {}), onDate: () => {}, onRegion: () => {}, onProduct: () => {}, onView: () => {} }),
    }),
  );
}

const BANNED_WORDS = /récord|record|percentil|percentile|ranking|peor año|worst year|más seco desde|driest since/i;
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('HistoryView: the band of the reference years', () => {
  it('draws the band behind the year lines and the faint other years, in two neutral areas', async () => {
    const out = await setupComp();
    expect(out).toContain('years-band-outer');
    expect(out).toContain('years-band-inner');
    expect(out.indexOf('years-band')).toBeLessThan(out.indexOf('years-others'));
    expect(out.indexOf('years-band')).toBeLessThan(out.indexOf('chart-marks'));
    // never in the colours of the SPI classes, the years or a status
    expect(out).not.toMatch(/class="years-band-(outer|inner)"[^>]*fill=/);
  });

  it('names the band in the legend with the real reference range, and offers it as a checked box', async () => {
    const out = await setupComp();
    expect(out).toContain('Rango 1991–2025');
    expect(out).toContain('Mitad central de 1991–2025');
    expect(out).toMatch(/<input type="checkbox" checked=""[^>]*\/><span>Mostrar la banda 1991–2025<\/span>/);
  });

  it('adds the band and the count to the table alternative; the count is blank where the subject year has no value', async () => {
    const out = await setupComp();
    for (const c of ['Mínimo de 1991–2025', 'Mitad central de 1991–2025', 'Máximo de 1991–2025', 'Años de 1991–2025 con media igual o más baja que 2026']) expect(out).toContain(c);
    expect(out).toContain('−0.60 a 0.60');
    // 1 Jan: 0 years; 11 Jan: 1; 21 Jan: 2; 1 Feb (CHIRPS has no value): blank
    expect(out).toMatch(/<th scope="row">1 ene<\/th>.*?<td class="num">0<\/td><\/tr>/);
    expect(out).toMatch(/<th scope="row">21 ene<\/th>.*?<td class="num">2<\/td><\/tr>/);
    expect(out).toMatch(/<th scope="row">1 feb<\/th>.*?<td class="num"><\/td><\/tr>/);
  });

  it('shows no band, no position and no band wording in a package without a compendium', async () => {
    const out = await setupComp({ compendium: 'absent' });
    expect(out).not.toContain('years-band');
    expect(out).not.toContain('Rango 1991');
    expect(out).not.toContain('Mostrar la banda');
    expect(out).not.toContain('hi-position');
    expect(out).toContain('GCI no calcula estadísticas entre años');
  });

  it('shows no band while the file is on its way, and the position says it is loading', async () => {
    const out = await setupComp({ noFile: true });
    expect(out).not.toContain('years-band');
    expect(out).toContain('hi-position');
    expect(out).toContain('Cargando…');
  });

  it('is absent too when the compendium is not available, and then gives the engine note', async () => {
    const out = await setupComp({ compendium: { status: 'not_available', note: 'Sin años de referencia suficientes.' } });
    expect(out).not.toContain('years-band');
    expect(out).not.toContain('hi-position');
    expect(out).toContain('Sin años de referencia suficientes.');
    expect(out).toMatch(/<p class="fineprint" lang="es">Sin años de referencia suficientes\.<\/p>/);
  });

  it('follows the selected source: ERA5 has its own band file and is never mixed with CHIRPS', async () => {
    const out = await setupComp({ product: 'spa03', date: '2026-01-11' });
    expect(text(out)).toContain('la media de Honduras (Reconstrucción climática ([SINTÉTICO] ERA5)) fue −0.35. De los 34 años completos (1991–2025), 1 tuvo una media igual o más baja');
    expect(text(out)).not.toContain('35 años completos');
    expect(text(out)).not.toContain('la media de Honduras (Satélites');
  });
});

describe('HistoryView: the subject year against the reference years', () => {
  it('writes the title from the subject year and the reference range, with its info tip', async () => {
    const out = await setupComp();
    expect(out).toContain('2026 frente a 1991–2025');
    expect(out).toContain('Cuántos años tuvieron una media igual o más baja');
  });

  it('counts the years at or below: the sentence with its plural, and the years as buttons listed by year', async () => {
    const out = await setupComp({ date: '2026-01-21' });
    expect(text(out)).toContain('El 21 de enero de 2026, la media de Honduras (Satélites y estaciones ([SINTÉTICO] CHIRPS)) fue −0.30. De los 35 años completos (1991–2025), 2 tuvieron una media igual o más baja en esa fecha:');
    expect(out.indexOf('>2009<')).toBeLessThan(out.indexOf('>2025</button>'));
  });

  it('uses the singular for one year', async () => {
    const out = await setupComp({ date: '2026-01-11' });
    expect(text(out)).toContain('De los 35 años completos (1991–2025), 1 tuvo una media igual o más baja en esa fecha:');
    expect(out).toContain('aria-label="Añadir 2009 a las curvas"');
  });

  it('says "ninguno" when no reference year was at or below', async () => {
    const out = await setupComp({ date: '2026-01-01' });
    expect(text(out)).toContain('Ninguno de los 35 años completos (1991–2025) tuvo una media igual o más baja en esa fecha.');
    expect(out).not.toContain('hist-pos-years');
  });

  it('reads the dekad by month and day: another year of the shown date gives the same row', async () => {
    const out = await setupComp({ date: '2025-01-21', year: 2025 });
    expect(text(out)).toContain('El 21 de enero de 2026, la media de Honduras');
    expect(text(out)).toContain('2 tuvieron una media igual o más baja');
  });

  it('says so when the subject year has no value at that dekad, and still draws the band', async () => {
    const out = await setupComp({ date: '2025-07-21', year: 2025 });
    expect(text(out)).toContain('Satélites y estaciones ([SINTÉTICO] CHIRPS) no tiene dato de 2026 para el 21 de julio.');
    expect(out).toContain('years-band-outer');
    expect(out).not.toContain('hist-pos-years');
  });

  it('on a dekad with no reference year and no subject value, the subject message is the one given', async () => {
    const out = await setupComp({ date: '2025-02-21', year: 2025 });
    expect(text(out)).toContain('no tiene dato de 2026 para el 21 de febrero.');
    expect(text(out)).not.toContain('tuvo una media igual o más baja');
  });

  it('puts each listed year on the curves with a button: a year in the package is enabled, one already drawn or outside it is not', async () => {
    const out = await setupComp({ date: '2026-01-21', initialYears: [2026] });
    expect(out).toMatch(/<button type="button" class="btn hist-pos-year num" aria-pressed="false" aria-label="Añadir 2025 a las curvas" title="Añadir 2025 a las curvas">2025<\/button>/);
    // 2009 is not a year of the package: it cannot be drawn
    expect(out).toMatch(/aria-label="Añadir 2009 a las curvas"[^>]*disabled=""/);
    const both = await setupComp({ date: '2026-01-21' });
    expect(both).toMatch(/aria-pressed="true" aria-label="2025 ya está en las curvas"[^>]*disabled=""/);
  });

  it('puts the engine note under the sentence, as Spanish text', async () => {
    const out = await setupComp();
    expect(out).toMatch(/<p class="fineprint" lang="es">Es historia observada, no un pronóstico\. Los dos productos no se mezclan\.<\/p>/);
  });

  it('never says record, ranking, percentile, worst year or driest since, in either language', async () => {
    for (const locale of ['es', 'en'] as const) {
      for (const date of ['2026-01-01', '2026-01-11', '2026-01-21', '2025-07-21']) {
        const out = await setupComp({ date, locale, year: date.startsWith('2025') ? 2025 : 2026 });
        expect(text(out)).not.toMatch(BANNED_WORDS);
      }
    }
  });

  it('speaks English', async () => {
    const out = await setupComp({ date: '2026-01-21', locale: 'en' });
    expect(out).toContain('2026 against 1991–2025');
    expect(text(out)).toContain('On 21 January 2026, the average of Honduras (Satellites and stations ([SINTÉTICO] CHIRPS)) was −0.30. Of the 35 full years (1991–2025), 2 had an equal or lower average on that date:');
    expect(out).toContain('Show the 1991–2025 band');
    expect(out).toContain('Middle half of 1991–2025');
    const none = await setupComp({ date: '2026-01-01', locale: 'en' });
    expect(text(none)).toContain('None of the 35 full years (1991–2025) had an equal or lower average on that date.');
  });
});

describe('HistoryView: how to read it, with a compendium', () => {
  it('says what is computed between years instead of claiming nothing is, and shows the package note', async () => {
    const out = await setupComp();
    expect(text(out)).toContain('Entre años solo se calculan la banda de 1991–2025 y cuántos años tuvieron una media igual o más baja; los calcula el motor.');
    expect(out).not.toContain('GCI no calcula estadísticas entre años');
    expect(out).toContain('Entre años solo se calculan la banda y el conteo del compendio.'); // cross_year_scope, from the catalog
  });
});
