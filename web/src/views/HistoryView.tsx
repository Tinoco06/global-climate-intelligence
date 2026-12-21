import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { CompendiumFile, StatsFile } from '../types';
import type { YearStore } from '../data/years';
import { formatDateFull, formatDateLong, formatDayMonth, formatDayMonthLong, yearSlots } from '../domain/dates';
import { MAX_CURVE_YEARS, SLOTS, addPick, defaultCurveYears, historyMatrix, meanBySlot, pickedYears, picksFrom, removePick, sameDate, withShownYear, type CurvePicks, type SameDate } from '../domain/history';
import { bandBySlot, compendiumRef, countBySlot, hasBand, positionAt, rangeText, referenceLabel } from '../domain/compendium';
import { dekadSlot } from '../domain/timeline';
import { fmtNum, fmtPct } from '../domain/format';
import { productText } from '../domain/products';
import { HistoryMatrix } from '../charts/HistoryMatrix';
import { YearsChart, type YearLine } from '../charts/YearsChart';
import { spiDomain } from '../charts/scale';
import { Icon } from '../components/Icon';
import { InfoTip } from '../components/InfoTip';
import { Note, Section } from '../components/ui';
import { useCompendium } from '../hooks/useCompendium';
import { useYearStats } from '../hooks/useYearStats';
import { useI18n } from '../i18n';
import { nameOf, type ViewProps } from './common';

export interface HistoryViewProps extends ViewProps {
  /** brings the statistics of the other years, each file verified */
  store: YearStore;
  /** a date chosen in the matrix: its year and exact date, through the same path as the year selector */
  onPick: (year: number, date: string) => void;
  /** a file that fails verification stops the app */
  onFatal: (e: Error) => void;
  /** the years the curves start with, instead of the shown year and the one before it */
  initialYears?: number[];
}

const SLOT_DATES = yearSlots(2001);

/** The years of the curves and of the comparison: chips with their colour and a way to add one, four at most. */
function YearPicker({ years, picks, onChange }: { years: readonly number[]; picks: CurvePicks; onChange: (picks: CurvePicks) => void }) {
  const { t } = useI18n();
  const chosen = pickedYears(picks);
  const full = chosen.length >= MAX_CURVE_YEARS;
  const free = [...years].sort((a, b) => b - a).filter((y) => !picks.includes(y));
  return (
    <fieldset className="hist-years">
      <legend className="hist-years-legend">{t.history.pickLegend}</legend>
      <ul className="hist-chips">
        {chosen.map(({ year: y, slot }) => (
          <li key={y} className="chip hist-chip">
            <span className={`chart-key chart-key-y${slot}`} aria-hidden="true" />
            <span className="num">{y}</span>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={() => onChange(removePick(picks, y))}
              disabled={chosen.length <= 1}
              aria-label={t.history.pickRemove(y)}
              title={t.history.pickRemove(y)}
            >
              <Icon name="close" className="icon icon-sm" />
            </button>
          </li>
        ))}
      </ul>
      <label className="hist-add">
        <span className="sr-only">{t.history.pickAdd}</span>
        <select
          value=""
          disabled={full || free.length === 0}
          onChange={(e) => {
            const y = Number(e.target.value);
            if (Number.isInteger(y)) onChange(addPick(picks, y, years));
          }}
        >
          <option value="">{t.history.pickChoose}</option>
          {free.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </label>
      {full && <p className="fineprint">{t.history.pickFull(MAX_CURVE_YEARS)}</p>}
    </fieldset>
  );
}

/** One value of a year's column, or the message that stands for the whole column. */
function sameRows(r: SameDate, t: ReturnType<typeof useI18n>['t']): string[] | string {
  if (r.state === 'pending') return t.history.samePending;
  if (r.state === 'no_date') return t.history.sameNoDate;
  const { record, region } = r;
  if (!record) return t.history.sameNoRecord;
  return [
    fmtNum(record.mean) ?? t.common.noData,
    fmtPct(record.share_le_minus1, 0) ?? t.common.noData,
    record.share_le_minus2 === undefined ? t.common.noData : (fmtPct(record.share_le_minus2, 0) ?? t.common.noData),
    fmtPct(record.valid_area_fraction, 0) ?? t.common.noData,
    region ? (fmtNum(region.full_cell_equivalents, 1) ?? t.common.noData) : t.common.noData,
  ];
}

/**
 * The published values of the same dekad in several years, one column per year. Nothing is subtracted, ordered or
 * highlighted; a year without that dekad says so and never shows another date.
 */
function SameDateTable({ columns, region, product, from, shownYear }: { columns: readonly SameDate[]; region: string; product: string; from: string; shownYear: number }) {
  const { t, locale } = useI18n();
  const dayMonth = formatDayMonth(from, locale);
  const labels = [t.history.rowMean, t.history.rowLe1, t.history.rowLe2, t.history.rowValid, t.history.rowCells];
  const body = columns.map((c) => sameRows(c, t));
  return (
    <div className="tablewrap hist-same" tabIndex={0} role="region" aria-label={t.history.sameCaption(dayMonth, region, product)}>
      <table className="data">
        <caption className="sr-only">{t.history.sameCaption(dayMonth, region, product)}</caption>
        <thead>
          <tr>
            <th scope="col" />
            {columns.map((c) => (
              <th key={c.year} scope="col" className="num">
                <span>{c.year}</span>
                {c.state === 'ok' && <span className="hist-same-date">{formatDateLong(c.date, locale)}</span>}
                {c.year === shownYear && <span className="hist-same-date">{t.history.sameShown}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, ri) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {body.map((b, ci) => {
                if (typeof b === 'string') return ri === 0 ? <td key={columns[ci]?.year} rowSpan={labels.length} className="hist-same-msg">{b}</td> : null;
                return (
                  <td key={columns[ci]?.year} className="num">
                    {b[ri]}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Texts of the data package that bear on reading several years together (Spanish, as written there). */
const NOTE_IDS = ['baseline_in_sample', 'software_versions_differ', 'no_cross_year_statistics', 'cross_year_scope'] as const;

/**
 * The subject year against the reference years at one dekad: what the engine counted, in a sentence, and the years
 * that count as buttons that add them to the curves. Years are listed by year, never by value; nothing is ordered.
 */
function Position({
  file,
  region,
  regionId,
  product,
  date,
  subjectYear,
  range,
  picks,
  years,
  onChange,
}: {
  file: CompendiumFile | null;
  region: string;
  regionId: string;
  product: string;
  date: string;
  subjectYear: number;
  range: string;
  picks: CurvePicks;
  years: readonly number[];
  onChange: (picks: CurvePicks) => void;
}) {
  const { t, locale } = useI18n();
  if (!file) return <p className="fineprint">{t.history.samePending}</p>;
  const row = positionAt(file, regionId, date);
  if (!row) return <p className="hist-pos-text">{t.history.positionNoRow}</p>;
  const subject = row.subject;
  if (!subject) return <p className="hist-pos-text">{t.history.positionNoSubject(product, subjectYear, formatDayMonthLong(`2001-${row.dekad}`, locale))}</p>;
  const mean = fmtNum(subject.mean) ?? t.common.noData;
  const head = t.history.positionMean(formatDateFull(subject.date, locale), region, product, mean);
  if (row.n === 0) return <p className="hist-pos-text">{`${head} ${t.history.positionNoReference(range)}`}</p>;
  if (subject.n_le === 0) return <p className="hist-pos-text">{`${head} ${t.history.positionNone(row.n, range)}`}</p>;
  const listed = [...subject.years_le].sort((a, b) => a - b);
  const full = pickedYears(picks).length >= MAX_CURVE_YEARS;
  return (
    <>
      <p className="hist-pos-text">{`${head} ${t.history.positionSome(row.n, subject.n_le, range)}`}</p>
      <ul className="hist-pos-years" aria-label={t.history.positionYearsAria}>
        {listed.map((y) => {
          const on = picks.includes(y);
          const label = on ? t.history.positionYearOn(y) : t.history.positionYearAdd(y);
          return (
            <li key={y}>
              <button
                type="button"
                className="btn hist-pos-year num"
                aria-pressed={on}
                aria-label={label}
                title={label}
                disabled={on || full || !years.includes(y)}
                onClick={() => onChange(addPick(picks, y, years))}
              >
                {y}
              </button>
            </li>
          );
        })}
      </ul>
      {full && listed.some((y) => !picks.includes(y)) && <p className="fineprint">{t.history.pickFull(MAX_CURVE_YEARS)}</p>}
    </>
  );
}

/**
 * History: the years of the package side by side for the selected region and source. A matrix of every year and dekad,
 * the curves of up to four years, and the same dekad in several years. The app's statistics are of one year at a time
 * (owner decision 2026-12-19). When the package has a compendium (schema 2.2, ADR-0024) the engine adds two things
 * between years, and only these: the band of the reference years behind the curves and, for the chosen dekad, how many
 * of those years had a mean at or below the subject year's. Both are counts and ranges of one source; this view
 * computes nothing, orders no year and never mixes CHIRPS with ERA5.
 */
export function HistoryView({ pkg, sel, store, onPick, onFatal, initialYears }: HistoryViewProps): ReactElement | null {
  const { t, locale } = useI18n();
  const { catalog } = pkg;
  const hist = pkg.history;
  const years = useMemo(() => hist?.catalog.years ?? [catalog.year], [hist, catalog.year]);
  const stats = useYearStats(store, sel.product, years, onFatal);
  const [picks, setPicks] = useState<CurvePicks>(() => picksFrom(initialYears ?? defaultCurveYears(years, catalog.year), years));
  // a newly shown year joins the curves; the years already drawn keep their colours
  useEffect(() => setPicks((p) => withShownYear(p, catalog.year, years)), [catalog.year, years]);
  const [showOthers, setShowOthers] = useState(false);
  const [showBand, setShowBand] = useState(true);
  const region = nameOf(pkg, sel.region);
  const product = productText(catalog, sel.product, locale);
  const rows = useMemo(() => historyMatrix(years, stats, sel.region), [years, stats, sel.region]);
  const loaded = rows.filter((r) => r.state === 'loaded').length;
  const picked = pickedYears(picks);
  const chosen = picked.map((p) => p.year);
  const noValueColor = catalog.legend.no_data_color;

  // the compendium of the selected product: absent in packages before 2.2, or not available
  const compendium = hist?.catalog.compendium;
  const ref = compendiumRef(hist?.catalog, sel.product);
  const file = useCompendium(store, sel.product, ref, compendium?.subject_year, onFatal);
  const range = ref ? referenceLabel(ref.reference_years) : '';
  const subjectYear = compendium?.subject_year ?? file?.subject_year ?? catalog.year;
  const band = file && ref ? bandBySlot(file, sel.region) : null;
  const bandOn = showBand && band !== null && hasBand(band);

  const lines: YearLine[] = picked.map(({ year, slot }) => {
    const s = stats.get(year);
    return { year, slot, values: s ? meanBySlot(s, sel.region) : Array.from({ length: SLOTS }, () => null), pending: !s };
  });
  const others = showOthers
    ? [...stats.entries()].filter(([y]) => !chosen.includes(y)).map(([year, s]: [number, StatsFile]) => ({ year, values: meanBySlot(s, sel.region) }))
    : [];
  const domain = spiDomain(...lines.map((l) => l.values), ...others.map((o) => o.values), ...(bandOn && band ? [band.min, band.max] : []));

  // the same dekad: the year shown first, then the other chosen years (three at most)
  const compareYears = [catalog.year, ...chosen.filter((y) => y !== catalog.year)].slice(0, MAX_CURVE_YEARS);
  const columns = compareYears.map((y) => sameDate(y === catalog.year ? pkg.stats[sel.product] : (stats.get(y) ?? null), sel.region, y, sel.date));
  // the table alternative carries the band and the count whenever the file is here
  const counts = countBySlot(file, sel.region);
  const notes = (hist?.catalog.limitations ?? []).filter((l) => (NOTE_IDS as readonly string[]).includes(l.id));

  return (
    <div className="view">
      <header className="view-head">
        <h3 className="view-title">{t.history.title}</h3>
        <p className="view-sub">{ref ? t.history.introCompendium : t.history.intro}</p>
      </header>

      <Section title={t.history.matrixTitle} id="hi-matrix">
        <p className="fineprint">{t.history.matrixLead(region, product)}</p>
        <HistoryMatrix
          rows={rows}
          selectedYear={catalog.year}
          selectedDate={sel.date}
          onPick={onPick}
          noValueColor={noValueColor}
          regionName={region}
          productName={product}
          loaded={loaded}
        />
      </Section>

      <Section
        title={t.history.curvesTitle}
        id="hi-curves"
        aside={
          <span className="psec-tips">
            <InfoTip id="regionMean" />
            {ref && <InfoTip id="yearsBand" />}
          </span>
        }
      >
        <p className="fineprint">{bandOn ? t.history.curvesLeadBand(region, product, range) : t.history.curvesLead(region, product)}</p>
        <YearPicker years={years} picks={picks} onChange={setPicks} />
        <YearsChart
          title={`${region}, ${product}`}
          description={`${t.history.curvesDesc(region, product, chosen.join(', '))}${bandOn ? ` ${t.history.bandDesc(range)}` : ''}`}
          lines={lines}
          others={others}
          band={bandOn && band ? { values: band, range } : undefined}
          legend={catalog.legend}
          domain={domain}
          selectedSlot={sel.date.startsWith(`${catalog.year}-`) ? dekadSlot(sel.date) : null}
          table={{
            caption: t.history.curvesTableCaption(region, product),
            columns: [
              { label: t.common.date },
              ...lines.map((l) => ({ label: String(l.year), num: true })),
              ...(band ? [t.history.tableMin(range), t.history.tableCentral(range), t.history.tableMax(range), t.history.tableCount(range, subjectYear)].map((label) => ({ label, num: true })) : []),
            ],
            rows: SLOT_DATES.map((d, s) => [
              formatDayMonth(d, locale),
              ...lines.map((l) => (l.pending ? t.history.samePending : (fmtNum(l.values[s] ?? null) ?? t.common.noData))),
              ...(band
                ? [
                    fmtNum(band.min[s] ?? null) ?? t.common.noData,
                    rangeText(band.q25[s] ?? null, band.q75[s] ?? null, t.history.bandTo, t.common.noData),
                    fmtNum(band.max[s] ?? null) ?? t.common.noData,
                    counts[s] ?? '',
                  ]
                : []),
            ]),
          }}
        />
        {ref && (
          <label className="hist-others">
            <input type="checkbox" checked={showBand} onChange={(e) => setShowBand(e.target.checked)} />
            <span>{t.history.bandToggle(range)}</span>
          </label>
        )}
        <label className="hist-others">
          <input type="checkbox" checked={showOthers} onChange={(e) => setShowOthers(e.target.checked)} />
          <span>{t.history.others}</span>
        </label>
        {showOthers && <p className="fineprint">{t.history.othersNote}</p>}
        {compendium?.status === 'not_available' && compendium.note && (
          <p className="fineprint" lang="es">
            {compendium.note}
          </p>
        )}
      </Section>

      {ref && (
        <Section title={t.history.positionTitle(subjectYear, range)} id="hi-position" aside={<InfoTip id="yearsAtOrBelow" />}>
          <div className="hist-pos">
            <p className="fineprint">{t.history.positionLead(region, product, formatDayMonth(sel.date, locale))}</p>
            <Position
              file={file}
              region={region}
              regionId={sel.region}
              product={product}
              date={sel.date}
              subjectYear={subjectYear}
              range={range}
              picks={picks}
              years={years}
              onChange={setPicks}
            />
            {compendium?.note && (
              <p className="fineprint" lang="es">
                {compendium.note}
              </p>
            )}
          </div>
        </Section>
      )}

      <Section title={t.history.sameTitle} id="hi-same" aside={<InfoTip id="validArea" />}>
        <p className="fineprint">{t.history.sameLead(formatDayMonth(sel.date, locale))}</p>
        <SameDateTable columns={columns} region={region} product={product} from={sel.date} shownYear={catalog.year} />
      </Section>

      <Section title={t.history.noteTitle} id="hi-note">
        <Note>
          <span>
            {ref ? t.history.noteSideBySideCompendium(range) : t.history.noteSideBySide} {t.history.noteBaseline}
          </span>
        </Note>
        {notes.length > 0 && (
          <>
            <p className="fineprint">{t.history.noteFromPackage}</p>
            <ul className="plainlist" lang="es">
              {notes.map((l) => (
                <li key={l.id}>{l.text}</li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </div>
  );
}
