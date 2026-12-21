import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { outlookBelow, outlookSection21, tinyLoadedOutlook, tinyPackageWithOutlook } from '../__fixtures__/tiny';
import type { OutlookSourceId, OutlookVar } from '../types';
import { I18nProvider } from '../i18n';
import type { OutlookChoice } from './common';
import { OutlookView } from './OutlookView';

const render = async (target: string, over: Partial<OutlookChoice> = {}, locale: 'es' | 'en' = 'es') => {
  const pkg = await tinyPackageWithOutlook();
  const choice: OutlookChoice = { source: 'iri', variable: 'precip', target, ...over };
  const props = { pkg, sel: { product: 'spc03' as const, region: 'HN', date: '2026-01-01' }, onDate: () => {}, onRegion: () => {}, onProduct: () => {}, onView: () => {}, choice, onChoice: () => {} };
  return renderToStaticMarkup(createElement(I18nProvider, { locale, children: createElement(OutlookView, props) }));
};

const pct = (source: OutlookSourceId, variable: OutlookVar, target: string) => `(${outlookBelow(source, variable, target)} %)`;
/** The radio buttons of the group with this accessible label, in order. */
const radios = (html: string, label: string) => {
  const group = new RegExp(`<div[^>]*role="radiogroup"[^>]*aria-label="${label}"[^>]*>([\\s\\S]*?)<span class="seg-ind"`).exec(html)?.[1] ?? '';
  return group.match(/<button[\s\S]*?<\/button>/g) ?? [];
};

describe('OutlookView: season selector', () => {
  it('offers one option per season with its short name and lead, the chosen one checked', async () => {
    const out = await render('2027-02');
    const opts = radios(out, 'Trimestre');
    expect(opts).toHaveLength(3);
    expect(opts[0]).toContain('ene–mar 2027');
    expect(opts[0]).toContain('plazo 1 mes');
    expect(opts[2]).toContain('mar–may 2027');
    expect(opts[2]).toContain('plazo 3 meses');
    expect(opts.map((o) => o.includes('aria-checked="true"'))).toEqual([false, true, false]);
    // one tab stop, on the checked option; every option is a native button
    expect(opts.map((o) => o.includes('tabindex="0"'))).toEqual([false, true, false]);
  });

  it('wraps on a narrow screen (the control opts into the wrapping layout)', async () => {
    expect(await render('2027-01')).toMatch(/class="seg seg-wrap"[^>]*role="radiogroup"[^>]*aria-label="Trimestre"/);
  });

  it('puts the package lead note, in Spanish, under the selector', async () => {
    const out = await render('2027-01');
    const note = outlookSection21().lead_note as string;
    expect(out).toContain(`<p class="fineprint" lang="es">${note}</p>`);
    expect(out.indexOf('aria-label="Trimestre"')).toBeLessThan(out.indexOf(note));
    expect(out.indexOf(note)).toBeLessThan(out.indexOf('aria-label="Variable"'));
  });

  it('names the selected season in the title, and a different one in another season', async () => {
    expect(await render('2027-01')).toContain('Perspectiva para enero–marzo de 2027');
    expect(await render('2027-03')).toContain('Perspectiva para marzo–mayo de 2027');
    expect(await render('2027-02', {}, 'en')).toContain('Outlook for February–April 2027');
  });
});

describe('OutlookView: the chosen season decides the probabilities', () => {
  it('shows the region probabilities of the selected season, not of another', async () => {
    const a = await render('2027-01', { source: 'nmme' });
    const b = await render('2027-02', { source: 'nmme' });
    expect(a).toContain(pct('nmme', 'precip', '2027-01'));
    expect(a).toContain(pct('iri', 'precip', '2027-01'));
    expect(b).toContain(pct('nmme', 'precip', '2027-02'));
    expect(b).toContain(pct('iri', 'precip', '2027-02'));
    expect(b).not.toContain(pct('nmme', 'precip', '2027-01'));
    expect(a).not.toContain(pct('nmme', 'precip', '2027-02'));
  });

  it('follows the variable inside a season', async () => {
    const out = await render('2027-02', { variable: 'temp' });
    expect(out).toContain(pct('nmme', 'temp', '2027-02'));
    expect(out).not.toContain(pct('nmme', 'precip', '2027-02'));
  });
});

describe('OutlookView: a season one source does not forecast', () => {
  it('disables that source, says why and what the map shows, and keeps the sources apart', async () => {
    const out = await render('2027-03', { source: 'nmme' });
    const [iri, nmme] = radios(out, 'En el mapa');
    expect(iri).toContain('Columbia (IRI)');
    expect(iri).toContain('disabled=""');
    expect(iri).toContain('sin pronóstico');
    expect(iri).toContain('Esta fuente no tiene pronóstico para el trimestre elegido');
    expect(nmme).not.toContain('disabled');
    expect(nmme).toContain('aria-checked="true"');
    expect(out).toContain('IRI no publica un pronóstico calibrado para este trimestre. El mapa muestra NMME (probabilidades crudas, sin calibrar).');
  });

  it('says the source has no forecast in the region section and gives no agree or disagree verdict', async () => {
    const out = await render('2027-03', { source: 'nmme' });
    expect(out).toContain('Sin pronóstico de esta fuente para este trimestre');
    expect(out).toContain(pct('nmme', 'precip', '2027-03'));
    expect(out).not.toContain('Las dos fuentes señalan');
    expect(out).not.toContain('no coinciden');
    // no probabilities of IRI are invented for it
    expect(out).not.toContain(pct('iri', 'precip', '2027-03'));
  });

  it('shows neither the note nor a disabled option where both sources forecast', async () => {
    const out = await render('2027-01');
    expect(radios(out, 'En el mapa').some((o) => o.includes('disabled'))).toBe(false);
    expect(out).not.toContain('no publica un pronóstico');
    expect(out).toContain('Las dos fuentes señalan');
  });

  it('lists, in the sources disclosure, only what the source published for the season', async () => {
    const out = await render('2027-03');
    const iriDisclosure = /<details[^>]*>\s*<summary>Fuente iri<\/summary>([\s\S]*?)<\/details>/.exec(out)?.[1] ?? '';
    expect(iriDisclosure).toContain('Sin pronóstico de esta fuente para este trimestre');
    expect(iriDisclosure).not.toContain('Archivo original');
  });
});

describe('OutlookView: context about El Niño predictability', () => {
  const note = outlookSection21().predictability_note!;

  it('appears, with a link to its source, only on the seasons the package flags', async () => {
    const flagged = await render('2027-02');
    expect(flagged).toContain(note.text);
    expect(flagged).toContain(`href="${note.url}"`);
    expect(flagged).toMatch(/<a [^>]*target="_blank"[^>]*>/);
    expect(flagged).toMatch(/<a [^>]*rel="noreferrer"[^>]*>/);
    expect(flagged).toContain(note.source);
    expect(flagged).toContain('Contexto, no una medida de acierto de GCI');
    for (const target of ['2027-01', '2027-03']) {
      const out = await render(target);
      expect(out).not.toContain(note.text);
      expect(out).not.toContain(note.url);
    }
  });
});

describe('OutlookView: sources disclosure follows the season', () => {
  it('shows the lead of the season and the file reference of the selected season', async () => {
    const pkg = await tinyPackageWithOutlook();
    const ref = (t: string) => pkg.catalog.outlook.sources!.find((r) => r.source === 'nmme' && r.variable === 'precip' && r.target === t)!;
    const first = await render('2027-01');
    const third = await render('2027-03');
    expect(first).toContain(ref('2027-01').original_sha256);
    expect(first).not.toContain(ref('2027-03').original_sha256);
    expect(third).toContain(ref('2027-03').original_sha256);
    expect(first).toContain('<dt>Plazo</dt><dd>1 mes</dd>');
    expect(third).toContain('<dt>Plazo</dt><dd>3 meses</dd>');
    expect(third).toContain(ref('2027-03').url);
    expect(third).toContain('2026-12-15');
  });
});

describe('OutlookView: season context text', () => {
  it('gives the dry-season context only to the January–March season', async () => {
    const dry = 'estación seca';
    expect(await render('2027-01')).toContain(dry);
    expect(await render('2027-02')).not.toContain(dry);
    expect(await render('2027-03')).not.toContain(dry);
  });
});

describe('outlook fixture', () => {
  it('has seasons where one lacks IRI', () => {
    const ol = tinyLoadedOutlook();
    expect(ol.seasons.some((s) => !s.sources.includes('iri'))).toBe(true);
  });
});
