import type { OutlookRegion, OutlookSourceId, OutlookVar } from '../types';
import { OUTLOOK_SOURCES } from '../types';
import { compareSources, fileKey, mostLikely, seasonNames, seasonOf, sourceAvailable } from '../domain/outlook';
import { formatDateLong, formatMonthYear } from '../domain/dates';
import { recordAt } from '../domain/stats';
import { classOf } from '../domain/legend';
import { className } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { productPlain } from '../domain/products';
import { TercileChart } from '../charts/TercileChart';
import { InfoTip } from '../components/InfoTip';
import { KV, Note, Section, Segmented, Tag } from '../components/ui';
import type { YearStore } from '../data/years';
import { useI18n, type Dict } from '../i18n';
import { nameOf, type OutlookChoice, type ViewProps } from './common';
import { EnsoAnalogs } from './EnsoAnalogs';

interface Props extends ViewProps {
  choice: OutlookChoice;
  /** Only what the reader changed: the stored source stays theirs, and a season without it shows the other one meanwhile. */
  onChoice: (patch: Partial<OutlookChoice>) => void;
  /** brings the files of the ENSO analog years (ADR-0025); without it that section is not drawn */
  store?: YearStore;
  /** a file that fails verification stops the app */
  onFatal?: (e: Error) => void;
}

const pct = (v: number | null) => `${Math.round(v ?? 0)} %`;

function headline(t: Dict, r: OutlookRegion | undefined, variable: OutlookVar, unavailable = false): string {
  if (unavailable) return t.outlook.noSourceForecast;
  const ml = mostLikely(r);
  if (ml.prob === null) return t.outlook.noForecast;
  if (ml.scenario === null) return t.outlook.noTilt;
  return t.outlook.mostLikely(t.outlook.scenarioWord[variable][ml.scenario], pct(ml.prob));
}

/**
 * Seasonal outlooks: probabilities of three scenarios for the coming season, from two forecast sources shown
 * separately. Forecast chrome is violet; observations never mix in. Below: what already happened, beside, not combined.
 */
export function OutlookView({ pkg, sel, choice, onChoice, store, onFatal }: Props) {
  const { t, glossary, classNames, locale } = useI18n();
  const o = pkg.catalog.outlook;
  const ol = pkg.outlook;
  if (o.status !== 'available' || !ol || !o.source_meta) {
    return (
      <div className="view">
        <header className="view-head">
          <h3 className="view-title">{t.outlook.title}</h3>
        </header>
        <Note>{t.outlook.noneValidated}</Note>
        {store && onFatal && <EnsoAnalogs pkg={pkg} sel={sel} store={store} onFatal={onFatal} />}
      </div>
    );
  }
  const { variable, target } = choice;
  const seasonInfo = seasonOf(ol, target);
  const name = nameOf(pkg, sel.region);
  const season = seasonInfo ? seasonNames(seasonInfo, locale).long : '';
  const has = (s: OutlookSourceId) => sourceAvailable(seasonInfo, s);
  const missing = OUTLOOK_SOURCES.filter((s) => !has(s));
  const shown = OUTLOOK_SOURCES.find(has);
  const byS = (s: OutlookSourceId) => ol.files[fileKey(s, variable, target)]?.regions[sel.region];
  // the dry-season context was written for January–March only: no other season gets it
  const dryContext = seasonInfo?.valid.from.endsWith('-01') === true && seasonInfo.valid.to.endsWith('-03');
  const pnote = seasonInfo?.predictability_note === true ? o.predictability_note : undefined;
  const cmp = compareSources(byS('iri'), byS('nmme'));
  const coarse = OUTLOOK_SOURCES.map(byS).find((r) => r?.coarse);
  const variableWord = t.outlook[variable].toLowerCase();

  // What already happened at the selected observation date and source: context beside the forecast, never combined.
  const past = recordAt(pkg.stats[sel.product], sel.region, sel.date).record;
  const pastCls = classOf(past?.mean ?? null, pkg.catalog.legend);

  return (
    <div className="view view-forecast">
      <header className="view-head">
        <h3 className="view-title">{t.outlook.titleFor(season)}</h3>
        <p className="view-sub">
          {t.outlook.sub} <InfoTip id="seasonalForecast" />
        </p>
        <p className="view-tags">
          <span className="chip chip-forecast">
            <span className="chip-dot" aria-hidden="true" />
            {t.outlook.dataClass}
          </span>
        </p>
      </header>

      <div className="field">
        <span className="field-label">{t.outlook.season}</span>
        <Segmented
          label={t.outlook.season}
          className="seg-wrap"
          options={ol.seasons.map((x) => ({ value: x.target, label: seasonNames(x, locale).short, sub: x.lead_months === null ? undefined : t.outlook.leadShort(x.lead_months) }))}
          value={target}
          onChange={(v) => onChoice({ target: v })}
        />
      </div>
      {o.lead_note && (
        <p className="fineprint" lang="es">
          {o.lead_note}
        </p>
      )}
      {pnote && (
        <Note>
          <strong>{t.outlook.contextLabel}.</strong>{' '}
          <span lang="es">{pnote.text}</span>{' '}
          <span className="fineprint">
            {t.outlook.contextSource}:{' '}
            <a href={pnote.url} target="_blank" rel="noreferrer" lang="es">
              {pnote.source}
            </a>
          </span>
        </Note>
      )}

      <div className="controls-row">
        <div className="field">
          <span className="field-label">{t.outlook.variable}</span>
          <Segmented
            label={t.outlook.variable}
            options={(['precip', 'temp'] as const).map((v) => ({ value: v, label: t.outlook[v] }))}
            value={variable}
            onChange={(v) => onChoice({ variable: v })}
          />
        </div>
        <div className="field">
          <span className="field-label">{t.outlook.onMap}</span>
          <Segmented
            label={t.outlook.onMap}
            options={OUTLOOK_SOURCES.map((s) => ({
              value: s,
              label: t.outlook.sourceShort[s],
              sub: has(s) ? t.outlook.sourceKind[s] : t.outlook.seasonNoSource,
              disabled: !has(s),
              title: has(s) ? undefined : t.outlook.seasonNoSourceTitle,
            }))}
            value={choice.source}
            onChange={(s) => onChoice({ source: s })}
          />
        </div>
      </div>
      {shown && missing.length > 0 && (
        <Note>
          {missing.map((m) => t.outlook.noSourceNote[m]).join(' ')} {t.outlook.mapShows(t.outlook.sourceShort[shown], t.outlook.mapShowsKind[shown])}
        </Note>
      )}

      <Section
        title={
          <>
            {name}
            <InfoTip id="terciles" />
          </>
        }
        id="ol-region"
      >
        <ul className="ol-heads">
          {OUTLOOK_SOURCES.map((s) => (
            <li key={s}>
              <span className="ol-src">
                {glossary[s].plain}
                <InfoTip id={s} />
              </span>
              <span>{headline(t, byS(s), variable, !has(s))}</span>
            </li>
          ))}
        </ul>
        <TercileChart
          rows={OUTLOOK_SOURCES.map((s) => ({ source: s, probs: has(s) ? byS(s) : undefined, unavailable: !has(s) }))}
          variable={variable}
          title={t.outlook.chartCaption(name, variableWord)}
          caption={t.outlook.chartAria(name, variableWord)}
        />
        {cmp.agree === true && cmp.scenario && <p className="lead-strong">{t.outlook.agree(t.outlook.scenarioWord[variable][cmp.scenario])}</p>}
        {cmp.agree === false && <p className="lead-strong">{t.outlook.disagree}</p>}
        {cmp.gap !== null && cmp.gap >= 10 && <p className="fineprint">{t.outlook.confidenceGap(fmtNum(cmp.gap, 0) ?? '')}</p>}
        <p className="fineprint">{t.outlook.compareNote}</p>
        {coarse && (
          <Note tone="warn">
            {t.outlook.coarse(name, coarse.n_cells)} <InfoTip id="outlookCells" />
          </Note>
        )}
        {variable === 'precip' && dryContext && <Note>{t.outlook.seasonContext}</Note>}
      </Section>

      {past && pastCls && (
        <Section
          title={
            <>
              {t.outlook.pastTitle}
              <InfoTip id="historical" />
            </>
          }
          id="ol-past"
        >
          <p className="chip chip-observed">
            <span className="chip-dot" aria-hidden="true" />
            {t.situation.observed}
          </p>
          <p>{t.outlook.past(name, className(pastCls, classNames), fmtNum(past.mean) ?? '', productPlain(sel.product, locale), formatDateLong(sel.date, locale))}</p>
          <p className="fineprint">{t.outlook.pastNote}</p>
        </Section>
      )}

      <Section title={t.outlook.sourcesTitle} id="ol-sources">
        {OUTLOOK_SOURCES.map((s) => {
          const m = o.source_meta?.[s];
          const ref = o.sources?.find((x) => x.source === s && x.variable === variable && (x.target ?? seasonInfo?.target) === target);
          if (!m) return null;
          const lead = ref?.lead_months ?? seasonInfo?.lead_months;
          return (
            <details key={s} className="disclosure ol-meta">
              <summary>{m.name}</summary>
              <KV
                rows={[
                  [t.outlook.issued, o.issue ? formatMonthYear(o.issue, locale) : t.sources.notProvided],
                  ...(ref ? [[t.outlook.published, ref.published ?? t.sources.notProvided] as const] : []),
                  [t.outlook.valid, season],
                  ...(lead != null ? [[t.outlook.lead, t.outlook.leadValue(lead)] as const] : []),
                  [t.outlook.leadNote, <span lang="es">{m.lead_note}</span>],
                  [t.outlook.method, <span lang="es">{m.method}</span>],
                  [t.outlook.calibration, <span lang="es">{m.calibration}</span>],
                  [t.outlook.reference, <span lang="es">{m.reference}</span>],
                  [t.outlook.resolution, <span lang="es">{m.resolution}</span>],
                  [t.outlook.licence, <span lang="es">{m.licence}</span>],
                  ...(ref
                    ? [
                        [t.outlook.retrieved, ref.retrieved_utc] as const,
                        [t.outlook.original, <span className="hash">{ref.original_sha256}</span>] as const,
                      ]
                    : []),
                ]}
              />
              {!has(s) && <p className="fineprint">{t.outlook.noSourceForecast}</p>}
              {o.region_method && (
                <p className="fineprint" lang="es">
                  {o.region_method}
                </p>
              )}
              <p className="fineprint">{t.outlook.limitations}</p>
              <ul className="plainlist" lang="es">
                {m.limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              {ref && <p className="fineprint hash">{ref.url}</p>}
            </details>
          );
        })}
      </Section>

      {o.pending_sources && o.pending_sources.length > 0 && (
        <Section title={t.outlook.pendingTitle} id="ol-pending">
          <ul className="pending" lang="es">
            {o.pending_sources.map((p) => (
              <li key={p.id}>
                <span className="pending-name">
                  {p.name} <Tag>{p.status}</Tag>
                </span>
                <span className="fineprint">{p.note}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {store && onFatal && <EnsoAnalogs pkg={pkg} sel={sel} store={store} onFatal={onFatal} />}
    </div>
  );
}
