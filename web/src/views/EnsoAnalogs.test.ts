import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  ENSO_CENAOS,
  ENSO_DATA_CLASS,
  ENSO_LICENCE,
  ENSO_LIMITS,
  ENSO_NOTE,
  ENSO_YEARS,
  buildManifestV2,
  compendiumFile,
  ensoFile,
  ensoMean,
  ensoSection,
  ensoStats,
  outlookSection21,
  rawFilesWithEnso,
  tinyBase,
  tinyBaseWithEnso,
  tinyLoadedOutlook,
  tinyYear,
} from '../__fixtures__/tiny';
import { YearStore } from '../data/years';
import { fmtNum } from '../domain/format';
import { yearView } from '../domain/yearView';
import { I18nProvider } from '../i18n';
import type { Locale } from '../i18n/locale';
import type { EnsoFile, EnsoSection, ProductId, ValuesFile } from '../types';
import { PRODUCT_IDS } from '../types';
import type { OutlookChoice } from './common';
import { OutlookView } from './OutlookView';

// the chart draws once its frame has a width; the server render has no layout, so give it one
vi.mock('../hooks/useElementWidth', () => ({ useElementWidth: () => [{ current: null }, 640] }));

interface Setup {
  product?: ProductId;
  locale?: Locale;
  enso?: EnsoSection | undefined;
  /** false: the catalog has no `enso` section at all (schema 2.2 and before) */
  withSection?: boolean;
  file?: EnsoFile | null;
  years?: number[];
  compendium?: boolean;
  /** the catalog does not name a compendium at all */
  noCompendiumInCatalog?: boolean;
  region?: string;
}

/** Perspectivas of the tiny 2.3 package, with the store holding what the section reads. */
async function render(o: Setup = {}): Promise<string> {
  const loaded = o.withSection === false ? await tinyBase() : await tinyBaseWithEnso(o.enso ?? ensoSection());
  const base = o.noCompendiumInCatalog ? { ...loaded, catalog: { ...loaded.catalog, compendium: undefined } } : loaded;
  const manifest = await buildManifestV2(rawFilesWithEnso());
  const store = new YearStore(manifest, { base: '/data/', fetchFn: async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }), cellCounts: { spc03: 2, spa03: 2 } });
  for (const y of o.years ?? ENSO_YEARS) for (const p of PRODUCT_IDS) store.seed({ product: p, year: y, stats: ensoStats(p, y), values: {} as ValuesFile, verified: {} });
  if (o.file !== null) store.seedEnso(o.file ?? ensoFile());
  if (o.compendium !== false) for (const p of PRODUCT_IDS) store.seedCompendium(compendiumFile(p));
  const section = outlookSection21();
  const shown = yearView(base, await tinyYear(2026));
  const pkg = { ...shown, catalog: { ...shown.catalog, outlook: section }, outlook: tinyLoadedOutlook(section) };
  const choice: OutlookChoice = { source: 'iri', variable: 'precip', target: '2027-01' };
  const props = {
    pkg,
    sel: { product: o.product ?? 'spc03', region: o.region ?? 'HN', date: '2026-01-01' },
    onDate: () => {},
    onRegion: () => {},
    onProduct: () => {},
    onView: () => {},
    choice,
    onChoice: () => {},
    store,
    onFatal: () => {},
  };
  return renderToStaticMarkup(createElement(I18nProvider, { locale: o.locale ?? 'es', children: createElement(OutlookView, props) }));
}

/** The text of the section only (from its title to the end of the view). */
const sectionOf = (html: string) => html.slice(html.indexOf('<div class="enso-block">'));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** The cells of the table row whose first cell is `label`. */
function row(html: string, label: string): string[] {
  const m = new RegExp(`<tr[^>]*><th scope="row">${label}</th>([\\s\\S]*?)</tr>`).exec(html);
  return [...(m?.[1] ?? '').matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => x[1] ?? '');
}
const heads = (html: string) => [...sectionOf(html).matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((x) => x[1] ?? '');
const v = (p: ProductId, year: number, slot: number) => fmtNum(ensoMean(p, year, slot)) as string;

describe('ENSO analog years section', () => {
  it('has its title, the visible label "Historia, no pronóstico" and a glossary tip, below the IRI and NMME content', async () => {
    const html = await render();
    const sec = sectionOf(html);
    expect(sec).toContain('Años con un Niño parecido');
    expect(sec).toMatch(/<span class="chip chip-observed enso-badge">[\s\S]*?Historia, no pronóstico<\/span>/);
    expect(sec).toContain('infotip-btn');
    expect(html.indexOf('id="ol-enso"')).toBeGreaterThan(html.indexOf('id="ol-sources"'));
    expect(html.indexOf('id="ol-enso"')).toBeGreaterThan(html.indexOf('id="ol-region"'));
    // a section of its own: the outlooks' markup closes before it
    expect(html.indexOf('class="enso-block"')).toBeGreaterThan(html.indexOf('id="ol-sources"'));
  });

  it('builds the lead sentence from the data: index value, season, file date, count, range, threshold, region and source', async () => {
    const t = text(sectionOf(await render()));
    expect(t).toContain('El Niño actual: el índice RONI de NOAA llegó a 2.15 en septiembre–noviembre de 2026 (archivo del 3 dic 2026).');
    expect(t).toContain('Estos son los 4 episodios de El Niño de 1991–2025 con un pico de al menos 1.5.');
    expect(t).toContain('Cada línea muestra qué pasó con la lluvia en Honduras, según Satélites y estaciones ([SINTÉTICO] CHIRPS), de julio a junio.');
  });

  it('follows a change of the data, not fixed text (another value, season, count and date)', async () => {
    const enso = ensoSection({
      latest: { season: 'DJF', year: 2027, anom: 1.87, text: 'x' },
      source: { ...ensoSection().source!, last_modified: 'Fri, 08 Jan 2027 10:00:00 GMT' },
      rule: { el_nino_min: 0.5, min_seasons: 5, analog_peak_min: 2, window: '' },
      analogs: ['1997–98'],
    });
    const file = ensoFile({ analogs: ensoFile().analogs.slice(1, 2) });
    const t = text(await render({ enso, file }));
    expect(t).toContain('llegó a 1.87 en diciembre de 2026–febrero de 2027 (archivo del 8 ene 2027)');
    expect(t).toContain('Este es el único episodio de El Niño de 1991–2025 con un pico de al menos 2.0.');
    expect(t).toContain('Regla: episodios de El Niño (RONI de al menos 0.5 durante 5 trimestres seguidos o más) con un pico de al menos 2.0.');
  });

  it('draws one line per episode, oldest first in the fixed colours, and the current episode in the emphasis colour (never cycled)', async () => {
    const html = await render();
    const lines = [...html.matchAll(/class="chart-line chart-line-y(\d)"/g)].map((m) => m[1]);
    expect(lines).toEqual(['2', '3', '4', '5', '1']);
    const legend = /<ul class="chart-legend">([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? '';
    const items = [...legend.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1] ?? '').trim());
    expect(items).toEqual(['1991–92 (pico 2.12)', '1997–98 (pico 2.28)', '2009–10 (pico 1.50)', '2015–16 (pico 2.25)', '2026–27 (hasta 21 oct)', 'Rango 1991–2025', 'Mitad central de 1991–2025']);
    expect(legend).toContain('chart-key-y5');
    // each line is named at its end
    for (const n of ['1991–92', '1997–98', '2009–10', '2015–16', '2026–27']) expect(html).toContain(`years-name">${n}<`);
  });

  it('starts the axis in July: months run jul … jun', async () => {
    const html = await render();
    const months = [...html.matchAll(/<text x="[\d.]+" y="[\d.]+" class="chart-tick">([a-zé]{3})<\/text>/g)].map((m) => m[1]);
    expect(months.slice(0, 12)).toEqual(['jul', 'ago', 'sep', 'oct', 'nov', 'dic', 'ene', 'feb', 'mar', 'abr', 'may', 'jun']);
  });

  it('puts the band behind the lines, re-ordered July to June: the table has the band of the calendar dekad', async () => {
    const html = await render();
    expect(html).toContain('years-band-outer');
    expect(html).toContain('years-band-inner');
    expect(html.indexOf('years-band')).toBeLessThan(html.indexOf('chart-line-y2'));
    // compendiumFile gives the empty dekad at calendar slot 5 (21 Feb), the only one without a band; 21 Feb is position 23 of July–June
    expect(row(html, '1 jul').slice(-3)).toEqual(['−2.00', '−0.60 a 0.60', '2.00']);
    expect(row(html, '21 feb').slice(-3)).toEqual(['Sin datos', 'Sin datos', 'Sin datos']);
  });

  it('has the accessible table: a row per dekad from July to June, a column per episode and the band, and no aggregate column', async () => {
    const html = await render();
    expect(heads(html)).toEqual([
      'Fecha',
      '1991–92 (pico 2.12)',
      '1997–98 (pico 2.28)',
      '2009–10 (pico 1.50)',
      '2015–16 (pico 2.25)',
      '2026–27 (hasta 21 oct)',
      'Mínimo de 1991–2025',
      'Mitad central de 1991–2025',
      'Máximo de 1991–2025',
    ]);
    const rows = [...sectionOf(html).matchAll(/<tr[^>]*><th scope="row">([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(rows).toHaveLength(36);
    expect(rows[0]).toBe('1 jul');
    expect(rows[17]).toBe('21 dic');
    expect(rows[18]).toBe('1 ene');
    expect(rows[35]).toBe('21 jun');
    expect(html).toContain('Media regional por periodo de 10 días, de julio a junio');
  });

  it('reads each episode from the per-year files of ONE product: CHIRPS values with CHIRPS, ERA5 values with ERA5', async () => {
    const chirps = await render({ product: 'spc03' });
    // 1 Jul of 1997 is slot 18 of 1997; 1 Jan of 1998 is slot 0 of 1998
    expect(row(chirps, '1 jul').slice(0, 5)).toEqual([v('spc03', 1991, 18), v('spc03', 1997, 18), v('spc03', 2009, 18), v('spc03', 2015, 18), v('spc03', 2026, 18)]);
    expect(row(chirps, '1 ene').slice(0, 4)).toEqual([v('spc03', 1992, 0), v('spc03', 1998, 0), v('spc03', 2010, 0), v('spc03', 2016, 0)]);
    const era5 = await render({ product: 'spa03' });
    expect(row(era5, '1 jul').slice(0, 5)).toEqual([v('spa03', 1991, 18), v('spa03', 1997, 18), v('spa03', 2009, 18), v('spa03', 2015, 18), v('spa03', 2026, 18)]);
    expect(row(era5, '1 jul')[1]).not.toBe(row(chirps, '1 jul')[1]);
    // the source is named in the text and in the chart, never both
    expect(text(sectionOf(era5))).toContain('en Honduras, según Reconstrucción climática ([SINTÉTICO] ERA5)');
    expect(sectionOf(era5)).not.toContain('CHIRPS');
    expect(sectionOf(chirps)).not.toContain('ERA5');
  });

  it('stops the current episode at the last dekad of the product: 21 Oct for CHIRPS, 1 Dec for ERA5; nothing for 2027', async () => {
    const chirps = await render({ product: 'spc03' });
    const col = (r: string[]) => r[4];
    expect(col(row(chirps, '21 oct'))).toBe(v('spc03', 2026, 29));
    expect(col(row(chirps, '1 nov'))).toBe('Sin datos');
    expect(col(row(chirps, '1 ene'))).toBe('Sin datos');
    expect(col(row(chirps, '21 jun'))).toBe('Sin datos');
    expect(chirps).toContain('2026–27 (hasta 21 oct)');
    const era5 = await render({ product: 'spa03' });
    expect(col(row(era5, '1 dic'))).toBe(v('spa03', 2026, 33));
    expect(col(row(era5, '11 dic'))).toBe('Sin datos');
    expect(era5).toContain('2026–27 (hasta 1 dic)');
  });

  it('follows the selected region', async () => {
    const html = await render({ region: 'HN-CH' });
    expect(text(html)).toContain('en Choluteca, según ');
    expect(row(html, '1 jul')[0]).toBe(fmtNum(ensoMean('spc03', 1991, 18) - 1));
  });

  it('shows no mean, median, count of lines, ranking or reading of the future', async () => {
    const sec = text(sectionOf(await render()));
    for (const w of ['promedio', 'mediana', 'ranking', 'orden de', 'será', 'se espera', 'probablemente', 'pronóstico de 2027', 'en promedio', 'más seco']) expect(sec.toLowerCase()).not.toContain(w);
    const en = text(sectionOf(await render({ locale: 'en' })));
    expect(en).not.toMatch(/on average|median|will be|expected to|forecast for 2027|ranking/i);
  });

  it('always shows the rule, the data class, the limitations, CENAOS with its link, the index source and the licence', async () => {
    const html = await render();
    const sec = sectionOf(html);
    expect(text(sec)).toContain('Regla: episodios de El Niño (RONI de al menos 0.5 durante 5 trimestres seguidos o más) con un pico de al menos 1.5. Se muestran todos los que cumplen la regla.');
    expect(sec).toContain(`<p class="fineprint" lang="es">${ENSO_DATA_CLASS}</p>`);
    expect(sec).toMatch(/<ul class="plainlist" lang="es">/);
    for (const l of ENSO_LIMITS) expect(sec).toContain(`<li>${l}</li>`);
    expect(sec).toContain(`<span lang="es">${ENSO_CENAOS.text}</span>`);
    expect(sec).toContain(`<a href="${ENSO_CENAOS.url}" target="_blank" rel="noopener noreferrer">Ver la perspectiva de CENAOS</a>`);
    expect(text(sec)).toContain('Índice: RONI de NOAA CPC, archivo del 3 dic 2026');
    expect(sec).toContain(`<span lang="es">${ENSO_LICENCE.text}</span>`);
    expect(sec).toContain(`<a href="${ENSO_LICENCE.url}" target="_blank" rel="noopener noreferrer">Aviso del NWS</a>`);
    // the rule and the notes come after the chart
    expect(sec.indexOf('Regla:')).toBeGreaterThan(sec.indexOf('chart-table'));
    expect(sec.indexOf(ENSO_CENAOS.text)).toBeGreaterThan(sec.indexOf('Regla:'));
  });

  it('does not follow a link that is not a web address', async () => {
    const html = await render({ enso: ensoSection({ cenaos: { text: 'texto', url: 'javascript:alert(1)' }, licence: { text: 'lic', url: 'data:text/html,x' } }) });
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('data:text');
    expect(html).not.toContain('Ver la perspectiva de CENAOS');
  });

  it('says the episode is over when there is no current one, and still shows the analogs', async () => {
    const html = await render({ enso: ensoSection({ current: null }), file: ensoFile({ current: null }) });
    const t = text(html);
    expect(t).toContain('Según el último archivo del RONI (3 dic 2026), no hay un episodio de El Niño en curso.');
    expect(t).not.toContain('El Niño actual');
    expect(t).toContain('Estos son los 4 episodios');
    expect(([...html.matchAll(/class="chart-line chart-line-y(\d)"/g)].map((m) => m[1]))).toEqual(['2', '3', '4', '5']);
  });

  it('says plainly that no episode meets the rule and draws no chart', async () => {
    const html = await render({ enso: ensoSection({ analogs: [] }), file: ensoFile({ analogs: [] }) });
    const t = text(sectionOf(html));
    expect(t).toContain('Ningún episodio de El Niño de 1991–2025 tuvo un pico de al menos 1.5.');
    expect(sectionOf(html)).not.toContain('chart-years');
    expect(t).toContain('Regla:');
  });

  it('shows only the catalog note when the section is not available', async () => {
    const html = await render({ enso: { status: 'not_available', note: ENSO_NOTE } });
    const sec = sectionOf(html);
    expect(sec).toContain(`<p class="fineprint" lang="es">${ENSO_NOTE}</p>`);
    expect(sec).toContain('Años con un Niño parecido');
    expect(sec).not.toContain('chart-years');
    expect(sec).not.toContain('Regla:');
    expect(sec).not.toContain('CENAOS');
  });

  it('shows nothing for a package without the section (schema 2.2 and before)', async () => {
    const html = await render({ withSection: false });
    expect(html).not.toContain('ol-enso');
    expect(html).not.toContain('Años con un Niño parecido');
    expect(html).not.toContain('Historia, no pronóstico');
    expect(html).toContain('id="ol-sources"');
  });

  it('says it is loading, and does not claim a count, while the ENSO file is not here', async () => {
    const html = await render({ file: null });
    const t = text(sectionOf(html));
    expect(t).toContain('Cargando los años de cada episodio…');
    expect(t).not.toContain('Estos son los');
    expect(t).not.toContain('Ningún episodio');
    expect(sectionOf(html)).not.toContain('chart-years');
  });

  it('keeps an episode whose years have not arrived as an absent line marked loading, never as zeros', async () => {
    const html = await render({ years: [2026, 2025] });
    expect(row(html, '1 jul').slice(0, 4)).toEqual(['Cargando…', 'Cargando…', 'Cargando…', 'Cargando…']);
    expect(text(html)).toContain('Estos son los 4 episodios');
  });

  it('draws no band when the package has no compendium, and says nothing about one', async () => {
    const html = await render({ compendium: false });
    expect(html).not.toContain('years-band');
    expect(html).not.toContain('Rango 1991');
    expect(heads(html)).toHaveLength(6);
  });

  it('falls back, when the catalog names no compendium, to the first year the package has for the range of the lead', async () => {
    const html = await render({ noCompendiumInCatalog: true });
    expect(text(sectionOf(html))).toContain('Estos son los 4 episodios de El Niño desde 1991 con un pico de al menos 1.5.');
    expect(html).not.toContain('years-band');
  });

  it('reads in English with the English date and the same data', async () => {
    const html = await render({ locale: 'en' });
    const t = text(html);
    expect(t).toContain('Years with a similar El Niño');
    expect(t).toContain('History, not a forecast');
    expect(t).toContain('The current El Niño: NOAA’s RONI index reached 2.15 in September–November 2026 (file of 3 Dec 2026).');
    expect(t).toContain('These are the 4 El Niño episodes of 1991–2025 with a peak of at least 1.5.');
    expect(t).toContain('1991–92 (peak 2.12)');
    expect(t).toContain('2026–27 (to 21 Oct)');
    expect(t).toContain('See the CENAOS outlook');
    // the texts written by the engine stay Spanish and say so
    expect(html).toContain(`<span lang="es">${ENSO_CENAOS.text}</span>`);
  });
});
