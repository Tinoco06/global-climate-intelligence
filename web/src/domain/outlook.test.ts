import { describe, expect, it } from 'vitest';
import { OUTLOOK_SEASONS, outlookSection20, outlookSection21, tinyLoadedOutlook } from '../__fixtures__/tiny';
import { classColors, compareSources, defaultTarget, fileKey, forecastWindow, mostLikely, normalizeSeasons, outlookClass, refTarget, resolveChoice, seasonOf, sourceAvailable } from './outlook';

const p = (below: number | null, normal: number | null, above: number | null) => ({ below, normal, above, dominant: null });

describe('seasonal outlook classes', () => {
  it('needs 40 % for a clear tilt and bins the most likely scenario', () => {
    expect(outlookClass(p(36, 33, 31))).toBe(0);
    expect(outlookClass(p(40, 30, 30))).toBe(1);
    expect(outlookClass(p(55, 25, 20))).toBe(2);
    expect(outlookClass(p(20, 15, 65))).toBe(11);
    expect(outlookClass(p(0, 0, 100))).toBe(12);
    expect(outlookClass(p(10, 45, 45))).toBe(5); // tie: first scenario in order wins (below, normal, above)
  });
  it('treats missing probabilities as no forecast, never as zero', () => {
    expect(outlookClass(p(null, 30, 30))).toBe(-1);
    expect(mostLikely(undefined)).toEqual({ scenario: null, prob: null });
  });
  it('has a colour for every class', () => {
    expect(classColors('precip')).toHaveLength(13);
    expect(classColors('temp')).toHaveLength(13);
  });
});

describe('source comparison (never combined)', () => {
  it('reports agreement and the confidence gap without averaging', () => {
    expect(compareSources(p(43, 30, 27), p(53, 17, 29))).toEqual({ agree: true, scenario: 'below', gap: 10 });
  });
  it('computes the gap on the displayed whole percentages', () => {
    expect(compareSources(p(42.9, 29.7, 27.3), p(53.4, 17.4, 29.2)).gap).toBe(10);
  });
  it('reports disagreement', () => {
    expect(compareSources(p(45, 30, 25), p(20, 30, 50)).agree).toBe(false);
  });
  it('gives no verdict when a source has no clear tilt', () => {
    expect(compareSources(p(36, 33, 31), p(60, 20, 20)).agree).toBeNull();
  });
});

describe('outlook seasons', () => {
  it('keys a file by source, variable and the first month of its season', () => {
    expect(fileKey('iri', 'precip', '2027-01')).toBe('iri_precip_2027-01');
    expect(fileKey('nmme', 'temp', '2027-06')).toBe('nmme_temp_2027-06');
  });

  it('passes the seasons of a 2.1 section through unchanged', () => {
    const seasons = normalizeSeasons(outlookSection21());
    expect(seasons).toEqual(OUTLOOK_SEASONS);
    expect(seasons.map((s) => s.sources)).toEqual([['iri', 'nmme'], ['iri', 'nmme'], ['nmme']]);
  });

  it('turns a 2.0 section (one `valid` period) into a single season', () => {
    const section = outlookSection20();
    expect(normalizeSeasons(section)).toEqual([
      { target: '2027-01', lead_months: 1, valid: { from: '2027-01', to: '2027-03', label: 'enero–marzo de 2027' }, sources: ['iri', 'nmme'] },
    ]);
    // lead = months from the issue to the first month; sources = those of the files
    expect(normalizeSeasons({ ...section, issue: '2026-10', sources: section.sources?.filter((r) => r.source === 'nmme') })[0]).toMatchObject({ lead_months: 3, sources: ['nmme'] });
  });

  it('gives no lead when a 2.0 section names no issue, and no seasons when it has neither form', () => {
    expect(normalizeSeasons({ ...outlookSection20(), issue: undefined })[0]?.lead_months).toBeNull();
    expect(normalizeSeasons({ sources: [] })).toEqual([]);
    expect(normalizeSeasons(undefined)).toEqual([]);
  });

  it('assigns a ref to its own season, or to the only season of a 2.0 package', () => {
    const [ref] = outlookSection21().sources!;
    expect(refTarget(ref!, OUTLOOK_SEASONS)).toBe('2027-01');
    const [old] = outlookSection20().sources!;
    expect(refTarget(old!, normalizeSeasons(outlookSection20()))).toBe('2027-01');
    expect(refTarget(old!, OUTLOOK_SEASONS)).toBeUndefined();
  });

  it('finds a season and which sources forecast it', () => {
    const ol = tinyLoadedOutlook();
    expect(seasonOf(ol, '2027-03')?.valid.from).toBe('2027-03');
    expect(seasonOf(ol, '2030-01')).toBeUndefined();
    expect(seasonOf(null, '2027-01')).toBeUndefined();
    expect(sourceAvailable(seasonOf(ol, '2027-01'), 'iri')).toBe(true);
    expect(sourceAvailable(seasonOf(ol, '2027-03'), 'iri')).toBe(false);
    expect(sourceAvailable(seasonOf(ol, '2027-03'), 'nmme')).toBe(true);
    expect(sourceAvailable(undefined, 'nmme')).toBe(false);
  });

  it('starts at the default season, or the first one when the default is unknown', () => {
    expect(defaultTarget(OUTLOOK_SEASONS, '2027-02')).toBe('2027-02');
    expect(defaultTarget(OUTLOOK_SEASONS, '2099-01')).toBe('2027-01');
    expect(defaultTarget(OUTLOOK_SEASONS)).toBe('2027-01');
    expect(defaultTarget([])).toBe('');
  });

  describe('resolveChoice', () => {
    const ol = tinyLoadedOutlook();
    const choice = { source: 'iri' as const, variable: 'precip' as const, target: '2027-01' };

    it('keeps a valid choice as it is', () => {
      expect(resolveChoice(choice, ol)).toBe(choice);
      expect(resolveChoice(choice, null)).toBe(choice);
    });

    it('moves the map to the available source when the chosen season has no forecast from the current one', () => {
      expect(resolveChoice({ ...choice, target: '2027-03' }, ol)).toEqual({ source: 'nmme', variable: 'precip', target: '2027-03' });
    });

    it('keeps the stored choice untouched, so the chosen source returns on a season that has it', () => {
      // the workspace stores only what the reader changed and resolves on every render
      const stored = { ...choice, target: '2027-03' };
      expect(resolveChoice(stored, ol).source).toBe('nmme');
      expect(stored.source).toBe('iri');
      expect(resolveChoice({ ...stored, target: '2027-01' }, ol).source).toBe('iri');
    });

    it('goes back to the default season when the package does not have the chosen one', () => {
      expect(resolveChoice({ ...choice, target: '2099-01' }, ol)).toEqual(choice);
    });
  });

  it('names the forecast window of the timeline after the selected season', () => {
    const label = (s: string) => `Pronóstico: ${s}`;
    expect(forecastWindow(OUTLOOK_SEASONS[0]!, 'es', label)).toEqual({ label: 'Pronóstico: enero–marzo de 2027', short: 'ene–mar 2027' });
    expect(forecastWindow(OUTLOOK_SEASONS[2]!, 'es', label)).toEqual({ label: 'Pronóstico: marzo–mayo de 2027', short: 'mar–may 2027' });
    expect(forecastWindow(OUTLOOK_SEASONS[1]!, 'en', label).short).toBe('Feb–Apr 2027');
  });
});
