import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { tinyBase, tinyPackage, tinyYear } from '../__fixtures__/tiny';
import { I18nProvider } from '../i18n';
import { yearView } from '../domain/yearView';
import { SourcesView } from './SourcesView';

const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(I18nProvider, { locale: 'es', children: el }));

describe('SourcesView on a year of the 2.x package', () => {
  const props = (pkg: Awaited<ReturnType<typeof tinyPackage>>) => ({ pkg, sel: { product: 'spc03' as const, region: 'HN', date: '2025-01-01' }, onDate: () => {}, onRegion: () => {}, onProduct: () => {}, onView: () => {} });

  it('shows the covered period and a provenance table with a row per year', async () => {
    const pkg = yearView(await tinyBase(), await tinyYear(2025));
    const out = html(createElement(SourcesView, props(pkg)));
    expect(out).toContain('1 ene 2025 – 21 ene 2026 (2025–2026); 39 de 39 periodos de 10 días');
    expect(out).toContain('Procedencia de 2 años');
    for (const c of ['Año', 'Cobertura', 'Archivo', 'ETag', 'Obtenido (UTC)', 'Versión del software', 'Estado de la actualización']) expect(out).toContain(c);
    expect(out).toContain('spi-chirps_2025.nc');
    expect(out).toContain('spi-chirps_2026.nc');
    expect(out).toContain('&quot;etag-spc03-2026&quot;');
    expect(out).toContain('1.9');
    expect(out).toContain('completo, 36 periodos');
    expect(out).toContain('en curso, 3 periodos');
    expect(out).toContain('no se calculan estadísticas entre años');
    expect(out).toContain('paquete tiny-test-2'.replace('paquete', 'Paquete'));
  });

  it('still renders a one-year package (no history)', async () => {
    const out = html(createElement(SourcesView, props(await tinyPackage())));
    expect(out).not.toContain('Procedencia de');
    expect(out).toContain('2026 (parcial)');
  });
});
