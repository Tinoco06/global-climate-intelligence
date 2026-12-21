import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { tinyBase } from '../__fixtures__/tiny';
import { I18nProvider } from '../i18n';
import { yearOptions } from '../domain/years';
import { LEGEND } from '../__fixtures__/tiny';
import { Timeline } from './Timeline';
import { YearSelect } from './YearSelect';
import type { Locale } from '../i18n/locale';

const html = (el: ReturnType<typeof createElement>, locale: Locale = 'es') =>
  renderToStaticMarkup(createElement(I18nProvider, { locale, children: el }));

describe('YearSelect', () => {
  it('is a labelled select with one option per year, incomplete years named', async () => {
    const options = yearOptions((await tinyBase()).catalog);
    const out = html(createElement(YearSelect, { options, value: 2026, loading: null, onChange: () => {} }));
    expect(out).toContain('<select');
    expect(out).toMatch(/<label[^>]*for="[^"]+"[^>]*class="sr-only"|<label[^>]*class="sr-only"[^>]*for=/);
    expect(out).toContain('Año que se muestra');
    expect(out).toContain('>2025</option>');
    expect(out).toContain('2026 (hasta 21 ene)');
    expect(out).toMatch(/<option value="2026" selected/);
    expect(out).not.toContain('disabled');
    expect(out).toContain('aria-busy="false"');
  });

  it('while a year loads, the choice shows that year, says so to assistive technology, and is not disabled', async () => {
    const options = yearOptions((await tinyBase()).catalog);
    const out = html(createElement(YearSelect, { options, value: 2026, loading: 2025, onChange: () => {} }));
    expect(out).toMatch(/<option value="2025" selected/);
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('role="status"');
    expect(out).toContain('Cargando 2025…');
    expect(out).not.toContain('disabled');
  });

  it('speaks English', async () => {
    const options = yearOptions((await tinyBase()).catalog);
    const out = html(createElement(YearSelect, { options, value: 2026, loading: null, onChange: () => {} }), 'en');
    expect(out).toContain('Year shown on the map');
    expect(out).toContain('2026 (to 21 Jan)');
  });
});

describe('Timeline with the year selector', () => {
  const base = { year: 2026, dates: ['2026-01-01', '2026-01-11'], selected: '2026-01-11', onSelect: () => {}, rows: [], legend: LEGEND, playing: false, onPlaying: () => {}, speed: 1 as const, onSpeed: () => {}, markers: [], forecast: null };

  it('puts the year selector in the controls, in the compact layout too, and names the year in the note', async () => {
    const options = yearOptions((await tinyBase()).catalog);
    for (const compact of [false, true]) {
      const out = html(createElement(Timeline, { ...base, compact, years: { options, value: 2026, loading: null, onChange: () => {} } }));
      expect(out).toContain('timeline-year');
      expect(out).toContain('with-year');
      if (!compact) expect(out).toContain('Última fecha con datos');
    }
    const other = html(createElement(Timeline, { ...base, selected: '2026-01-01', compact: false, years: { options, value: 2026, loading: null, onChange: () => {} } }));
    expect(other).toContain('Observado en 2026');
  });

  it('shows a loading note while another year is on its way, and keeps the controls', async () => {
    const options = yearOptions((await tinyBase()).catalog);
    const out = html(createElement(Timeline, { ...base, compact: false, years: { options, value: 2026, loading: 2025, onChange: () => {} } }));
    expect(out).toContain('<section class="timeline" aria-label="Línea de tiempo de 2026" aria-busy="true"');
    expect(out.match(/Cargando 2025…/g)?.length).toBe(2); // the visible note and the status read aloud
  });

  it('is unchanged without the selector (a package of one year)', () => {
    const out = html(createElement(Timeline, { ...base, compact: false }));
    expect(out).not.toContain('timeline-year');
    expect(out).not.toContain('with-year');
  });
});
