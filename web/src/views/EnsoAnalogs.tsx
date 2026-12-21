import { useMemo, type ReactElement } from 'react';
import type { EnsoSection, LoadedPackage } from '../types';
import type { YearStore } from '../data/years';
import type { Selection } from '../state';
import { bandBySlot, compendiumRef, hasBand, rangeText, referenceLabel } from '../domain/compendium';
import { formatDayMonth } from '../domain/dates';
import { ENSO_START_MONTH, analogLine, analogSlot, bandJulJun, currentLine, fileDate, lastValueDate, oldestFirst, seasonText, windowSlots, windowYears } from '../domain/enso';
import { fmtNum } from '../domain/format';
import { SLOTS } from '../domain/history';
import { productText } from '../domain/products';
import { YearsChart, type YearLine } from '../charts/YearsChart';
import { spiDomain } from '../charts/scale';
import { InfoTip } from '../components/InfoTip';
import { Section } from '../components/ui';
import { useCompendium } from '../hooks/useCompendium';
import { useEnso } from '../hooks/useEnso';
import { useYearStats } from '../hooks/useYearStats';
import { useI18n } from '../i18n';
import { nameOf } from './common';

export interface EnsoAnalogsProps {
  pkg: LoadedPackage;
  sel: Selection;
  /** brings the statistics of the years and the ENSO file, each verified */
  store: YearStore;
  /** a file that fails verification stops the app */
  onFatal: (e: Error) => void;
}

/** The dekads of the axis, July first, in a common year (only their day and month are read). */
const AXIS = windowSlots('2001-07-01');
const BLANK: (number | null)[] = Array.from({ length: SLOTS }, () => null);

/** A link from the package is followed only when it is an ordinary web address. */
const webUrl = (u: string | undefined): string | null => (u && /^https?:\/\/[^\s]+$/i.test(u) ? u : null);

function Badge() {
  const { t } = useI18n();
  return (
    <span className="chip chip-observed enso-badge">
      <span className="chip-dot" aria-hidden="true" />
      {t.enso.badge}
    </span>
  );
}

/**
 * Years with a similar El Niño (ADR-0025): what the regional rainfall did, July to June, in the El Niño episodes whose
 * peak reached the rule's threshold, next to the current episode and the band of the reference years. History, not a
 * forecast: one line per episode, one source at a time, and no mean, count of lines, ranking or reading of the future.
 * The package without the `enso` section (schema 2.2 and before) shows nothing.
 */
export function EnsoAnalogs({ pkg, sel, store, onFatal }: EnsoAnalogsProps): ReactElement | null {
  const { t } = useI18n();
  const enso = pkg.history?.catalog.enso;
  if (!enso) return null;
  if (enso.status !== 'available' || !enso.file || !enso.rule) {
    if (!enso.note) return null;
    return (
      <div className="enso-block">
        <Section title={t.enso.title} id="ol-enso">
          <Badge />
          <p className="fineprint" lang="es">
            {enso.note}
          </p>
        </Section>
      </div>
    );
  }
  return <Available pkg={pkg} sel={sel} store={store} onFatal={onFatal} enso={enso} />;
}

function Available({ pkg, sel, store, onFatal, enso }: EnsoAnalogsProps & { enso: EnsoSection }): ReactElement {
  const { t, locale } = useI18n();
  const catalog = pkg.history?.catalog;
  const rule = enso.rule as NonNullable<EnsoSection['rule']>;
  const region = nameOf(pkg, sel.region);
  const product = productText(pkg.catalog, sel.product, locale);
  const file = useEnso(store, enso, onFatal);
  const analogs = useMemo(() => (file ? oldestFirst(file.analogs) : []), [file]);
  const current = enso.current ?? null;

  // the calendar years the lines are read from (only years the package has: a year it lacks is never requested)
  const packageYears = useMemo(() => catalog?.years ?? [], [catalog]);
  const wanted = useMemo(() => {
    const ys = new Set<number>();
    for (const a of analogs) for (const y of windowYears(a.window.from)) ys.add(y);
    if (current) for (const y of windowYears(current.window.from)) ys.add(y);
    return [...ys].filter((y) => packageYears.includes(y)).sort((a, b) => a - b);
  }, [analogs, current, packageYears]);
  const stats = useYearStats(store, sel.product, wanted, onFatal);

  // the band of the reference years (ADR-0024), when the package has it for this product
  const ref = compendiumRef(catalog, sel.product);
  const cfile = useCompendium(store, sel.product, ref, catalog?.compendium?.subject_year, onFatal);
  const band = cfile && ref ? bandJulJun(bandBySlot(cfile, sel.region)) : null;
  const bandOn = band !== null && hasBand(band);
  const range = ref ? referenceLabel(ref.reference_years) : '';

  const reading = (from: string) => {
    const ys = windowYears(from);
    const [y0, y1] = ys;
    const missing = ys.some((y) => packageYears.includes(y) && !stats.has(y));
    return { y0: y0 ?? 0, a: y0 === undefined ? null : (stats.get(y0) ?? null), b: y1 === undefined ? null : (stats.get(y1) ?? null), pending: missing };
  };
  const lines: YearLine[] = analogs.map((a, i) => {
    const r = reading(a.window.from);
    return {
      year: r.y0,
      slot: analogSlot(i),
      values: r.pending ? BLANK : analogLine(r.a, r.b, sel.region, a.window),
      pending: r.pending,
      label: a.label,
      legendLabel: t.enso.legendAnalog(a.label, fmtNum(a.peak, 2) ?? ''),
    };
  });
  if (current) {
    const r = reading(current.window.from);
    const last = pkg.history?.catalog.products.find((p) => p.id === sel.product)?.coverage.last ?? null;
    const values = r.pending ? BLANK : currentLine(r.a, r.b, sel.region, current.window, last);
    const until = lastValueDate(values, current.window.from);
    lines.push({
      year: current.window.first_year,
      slot: 1,
      values,
      pending: r.pending,
      label: current.label,
      legendLabel: until ? t.enso.legendCurrent(current.label, formatDayMonth(until, locale)) : t.enso.legendCurrentNone(current.label),
    });
  }

  const domain = spiDomain(...lines.map((l) => l.values), ...(bandOn && band ? [band.min, band.max] : []));
  const date = fileDate(enso.source?.last_modified, locale);
  const latest = enso.latest;
  const anom = latest ? fmtNum(latest.anom, 2) : fmtNum(current?.peak, 2);
  const season = latest ? seasonText(latest, locale, latest.text) : current ? seasonText(current.peak_season, locale, '') : '';
  const min = fmtNum(rule.analog_peak_min, 1) ?? '';
  const span = ref ? t.enso.spanRange(range) : t.enso.spanSince(String(Math.min(...packageYears)));
  const noCurrent = date ? t.enso.leadNone(date) : t.enso.leadNoneNoDate;
  const withCurrent = date ? t.enso.leadCurrent(anom ?? '', season, date) : t.enso.leadCurrentNoDate(anom ?? '', season);
  const cenaos = enso.cenaos;
  const cenaosUrl = webUrl(cenaos?.url);
  const licenceUrl = webUrl(enso.licence?.url);
  const index = enso.index ?? 'RONI';
  const vars = { rachas: String(rule.min_seasons), minimo: fmtNum(rule.el_nino_min, 1) ?? '', pico: min };

  return (
    <div className="enso-block">
      <Section title={t.enso.title} id="ol-enso" aside={<InfoTip id="ensoAnalogs" vars={vars} />}>
        <Badge />
        <p className="enso-lead">
          {current && anom !== null ? withCurrent : noCurrent}
          {file && ` ${t.enso.leadAnalogs(analogs.length, span, min)}`}
          {analogs.length > 0 && ` ${t.enso.leadLines(region, product)}`}
        </p>
        <p className="fineprint">{t.enso.sourceHint}</p>
        {!file && <p className="fineprint">{t.enso.loading}</p>}
        {analogs.length > 0 && (
          <>
            <YearsChart
              title={t.enso.chartTitle(region, product)}
              description={`${t.enso.chartDesc(region, product, lines.map((l) => l.label ?? l.year).join(', '))}${bandOn ? ` ${t.history.bandDesc(range)}` : ''}`}
              lines={lines}
              band={bandOn && band ? { values: band, range } : undefined}
              legend={pkg.catalog.legend}
              domain={domain}
              selectedSlot={null}
              startMonth={ENSO_START_MONTH}
              table={{
                caption: t.enso.tableCaption(region, product),
                columns: [
                  { label: t.common.date },
                  ...lines.map((l) => ({ label: l.legendLabel ?? String(l.year), num: true })),
                  ...(band ? [t.history.tableMin(range), t.history.tableCentral(range), t.history.tableMax(range)].map((label) => ({ label, num: true })) : []),
                ],
                rows: AXIS.map((d, s) => [
                  formatDayMonth(d, locale),
                  ...lines.map((l) => (l.pending ? t.history.samePending : (fmtNum(l.values[s] ?? null) ?? t.common.noData))),
                  ...(band
                    ? [
                        fmtNum(band.min[s] ?? null) ?? t.common.noData,
                        rangeText(band.q25[s] ?? null, band.q75[s] ?? null, t.history.bandTo, t.common.noData),
                        fmtNum(band.max[s] ?? null) ?? t.common.noData,
                      ]
                    : []),
                ]),
              }}
            />
            {bandOn && <p className="fineprint">{t.enso.bandNote(range)}</p>}
          </>
        )}
        <div className="enso-notes">
          <p className="fineprint">
            {t.enso.rule(fmtNum(rule.el_nino_min, 1) ?? '', rule.min_seasons, min)}
          </p>
          {enso.data_class_note && (
            <p className="fineprint" lang="es">
              {enso.data_class_note}
            </p>
          )}
          {enso.limitations && enso.limitations.length > 0 && (
            <>
              <p className="fineprint enso-limits-title">{t.enso.limitsTitle}</p>
              <ul className="plainlist" lang="es">
                {enso.limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </>
          )}
          {cenaos && (
            <p className="fineprint">
              <span lang="es">{cenaos.text}</span>
              {cenaosUrl && (
                <>
                  {' '}
                  <a href={cenaosUrl} target="_blank" rel="noopener noreferrer">
                    {t.enso.cenaosLink}
                  </a>
                </>
              )}
            </p>
          )}
          <p className="fineprint">
            {date ? t.enso.sourceLine(index, date) : t.enso.sourceLineNoDate(index)}
            {enso.licence && (
              <>
                {'. '}
                <span lang="es">{enso.licence.text}</span>
                {licenceUrl && (
                  <>
                    {' '}
                    <a href={licenceUrl} target="_blank" rel="noopener noreferrer">
                      {t.enso.licenceLink}
                    </a>
                  </>
                )}
              </>
            )}
          </p>
        </div>
      </Section>
    </div>
  );
}
