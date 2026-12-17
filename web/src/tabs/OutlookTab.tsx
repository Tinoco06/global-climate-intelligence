import type { LoadedPackage, OutlookRegion, OutlookSourceId, OutlookVar, Tercile } from '../types';
import { OUTLOOK_SOURCES, TERCILES } from '../types';
import type { Selection } from '../state';
import { compareSources, fileKey, mostLikely, RAMPS } from '../domain/outlook';
import { formatDateLong, productDates } from '../domain/dates';
import { recordAt } from '../domain/stats';
import { classOf } from '../domain/legend';
import { className } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { productPlain } from '../domain/products';
import { glossary } from '../i18n/glossary';
import { InfoTip } from '../components/InfoTip';
import { Warning } from '../components/ui';
import { es } from '../i18n/es';

export interface OutlookChoice {
  source: OutlookSourceId;
  variable: OutlookVar;
}

interface Props {
  pkg: LoadedPackage;
  sel: Selection;
  choice: OutlookChoice;
  onChoice: (c: OutlookChoice) => void;
}

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v)} %`);

/** Three-scenario bar for one source and region: below / normal / above, each in its own colour. Never combined. */
function TercileBar({ r, variable }: { r: OutlookRegion | undefined; variable: OutlookVar }) {
  if (!r || r.below === null || r.normal === null || r.above === null) {
    return <p className="muted">{es.outlook.noForecast}</p>;
  }
  const ml = mostLikely(r);
  return (
    <div className="tbar">
      <div className="tbar-track" role="img" aria-label={TERCILES.map((t) => `${es.outlook.short[variable][t]} ${pct(r[t])}`).join(', ')}>
        {TERCILES.map((t) => (
          <span key={t} className="tbar-seg" style={{ flexGrow: Math.max(r[t] ?? 0, 0.5), background: RAMPS[variable][t][2] }} />
        ))}
      </div>
      <ul className="tbar-legend">
        {TERCILES.map((t) => (
          <li key={t} className={ml.scenario === t ? 'on' : ''}>
            <span className="swatch" style={{ background: RAMPS[variable][t][2] }} />
            <span>{es.outlook.short[variable][t]}</span>
            <span className="num">{pct(r[t])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function headline(r: OutlookRegion | undefined, variable: OutlookVar): string {
  if (!r || r.below === null) return es.outlook.noForecast;
  const ml = mostLikely(r);
  if (ml.scenario === null) return es.outlook.noTilt;
  return es.outlook.mostLikely(es.outlook.scenarioWord[variable][ml.scenario as Tercile], pct(ml.prob));
}

export function OutlookTab({ pkg, sel, choice, onChoice }: Props) {
  const o = pkg.catalog.outlook;
  const ol = pkg.outlook;
  if (o.status !== 'available' || !ol || !o.source_meta) {
    return (
      <div className="view">
        <header className="view-head">
          <h2 className="view-title">{es.outlook.title}</h2>
        </header>
        <Warning tone="info">{es.outlook.noneValidated}</Warning>
      </div>
    );
  }
  const { variable } = choice;
  const region = pkg.catalog.regions.find((r) => r.id === sel.region);
  const name = region?.name ?? sel.region;
  const byS = (s: OutlookSourceId) => ol.files[fileKey(s, variable)]?.regions[sel.region];
  const [ra, rb] = [byS('iri'), byS('nmme')];
  const cmp = compareSources(ra, rb);
  const coarseCells = ra?.coarse ? ra.n_cells : rb?.coarse ? rb.n_cells : null;

  // Context: what already happened (historical indicator, latest date of the finest product). Shown beside, not combined.
  const pastDates = productDates(pkg.catalog, 'spc03');
  const pastDate = pastDates[pastDates.length - 1] ?? '';
  const past = recordAt(pkg.stats.spc03, sel.region, pastDate).record;
  const pastCls = classOf(past?.mean ?? null, pkg.catalog.legend);

  return (
    <div className="view">
      <header className="view-head">
        <h2 className="view-title">{es.outlook.titleFor(o.valid?.label ?? '')}</h2>
        <p className="view-sub">
          {es.outlook.sub} <InfoTip id="seasonalForecast" />
        </p>
        <p className="view-tags">
          <span className="status-pill">{es.outlook.dataClass}</span>
        </p>
      </header>

      <div className="ol-controls">
        <div className="ctl" role="radiogroup" aria-label={es.outlook.variable}>
          <span className="ctl-label">{es.outlook.variable}</span>
          <div className="segmented">
            {(['precip', 'temp'] as const).map((v) => (
              <label key={v} className={variable === v ? 'seg on' : 'seg'}>
                <input type="radio" name="ol-var" checked={variable === v} onChange={() => onChoice({ ...choice, variable: v })} />
                <span className="seg-main">{es.outlook[v]}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="ctl" role="radiogroup" aria-label={es.outlook.onMap}>
          <span className="ctl-label">{es.outlook.onMap}</span>
          <div className="segmented">
            {OUTLOOK_SOURCES.map((s) => (
              <label key={s} className={choice.source === s ? 'seg on' : 'seg'}>
                <input type="radio" name="ol-src" checked={choice.source === s} onChange={() => onChoice({ ...choice, source: s })} />
                <span className="seg-main">{s === 'iri' ? 'Columbia (IRI)' : 'NMME'}</span>
                <span className="seg-term">{s === 'iri' ? 'calibrado' : 'sin calibrar'}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <section className="section" aria-labelledby="ol-region">
        <h3 id="ol-region" className="section-title">
          {name}
          <InfoTip id="terciles" />
        </h3>
        <div className="ol-sources">
          {OUTLOOK_SOURCES.map((s) => {
            const r = s === 'iri' ? ra : rb;
            return (
              <div key={s} className="ol-source">
                <h4>
                  {glossary[s].plain}
                  <InfoTip id={s} />
                </h4>
                <p className="ol-headline">{headline(r, variable)}</p>
                <TercileBar r={r} variable={variable} />
              </div>
            );
          })}
        </div>
        <p className="fineprint">{es.outlook.baseline}</p>
        {cmp.agree === true && cmp.scenario && (
          <p className="ol-verdict">{es.outlook.agree(es.outlook.scenarioWord[variable][cmp.scenario])}</p>
        )}
        {cmp.agree === false && <p className="ol-verdict">{es.outlook.disagree}</p>}
        {cmp.gap !== null && cmp.gap >= 10 && <p className="fineprint">{es.outlook.confidenceGap(fmtNum(cmp.gap, 0) ?? '')}</p>}
        <p className="fineprint">{es.outlook.compareNote}</p>
        {coarseCells !== null && (
          <Warning>
            {es.outlook.coarse(name, coarseCells)} <InfoTip id="outlookCells" />
          </Warning>
        )}
        {variable === 'precip' && <Warning tone="info">{es.outlook.seasonContext}</Warning>}
      </section>

      {past && pastCls && (
        <section className="section" aria-labelledby="ol-past">
          <h3 id="ol-past" className="section-title">
            {es.outlook.pastTitle}
            <InfoTip id="historical" />
          </h3>
          <p>
            {es.outlook.past(name, className(pastCls), fmtNum(past.mean) ?? '', productPlain('spc03'), formatDateLong(pastDate))}
          </p>
          <p className="fineprint">{es.outlook.pastNote}</p>
        </section>
      )}

      <section className="section" aria-labelledby="ol-src">
        <h3 id="ol-src" className="section-title">
          {es.outlook.sourcesTitle}
        </h3>
        {OUTLOOK_SOURCES.map((s) => {
          const m = o.source_meta?.[s];
          const ref = o.sources?.find((x) => x.source === s && x.variable === variable);
          if (!m) return null;
          return (
            <details key={s} className="details ol-meta">
              <summary>{m.name}</summary>
              <dl className="kv">
                <div>
                  <dt>{es.outlook.issued}</dt>
                  <dd>{o.issue}</dd>
                </div>
                <div>
                  <dt>{es.outlook.published}</dt>
                  <dd>{ref?.published ?? '—'}</dd>
                </div>
                <div>
                  <dt>{es.outlook.valid}</dt>
                  <dd>{o.valid?.label}</dd>
                </div>
                <div>
                  <dt>{es.outlook.lead}</dt>
                  <dd>{m.lead_note}</dd>
                </div>
                <div>
                  <dt>{es.outlook.method}</dt>
                  <dd>{m.method}</dd>
                </div>
                <div>
                  <dt>{es.outlook.calibration}</dt>
                  <dd>{m.calibration}</dd>
                </div>
                <div>
                  <dt>{es.outlook.reference}</dt>
                  <dd>{m.reference}</dd>
                </div>
                <div>
                  <dt>{es.outlook.resolution}</dt>
                  <dd>{m.resolution}</dd>
                </div>
                <div>
                  <dt>{es.outlook.licence}</dt>
                  <dd>{m.licence}</dd>
                </div>
                <div>
                  <dt>{es.outlook.retrieved}</dt>
                  <dd>{ref?.retrieved_utc}</dd>
                </div>
                <div>
                  <dt>{es.outlook.original}</dt>
                  <dd className="hash">{ref?.original_sha256}</dd>
                </div>
              </dl>
              <p className="fineprint">{o.region_method}</p>
              <ul className="plainlist">
                {m.limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              {ref && <p className="fineprint hash">{ref.url}</p>}
            </details>
          );
        })}
      </section>

      {o.pending_sources && o.pending_sources.length > 0 && (
        <section className="section" aria-labelledby="ol-pending">
          <h3 id="ol-pending" className="section-title">
            {es.outlook.pendingTitle}
          </h3>
          <ul className="plainlist">
            {o.pending_sources.map((p) => (
              <li key={p.id}>
                <strong>{p.name}</strong> <span className="status-pill">{p.status}</span>
                <br />
                <span className="muted">{p.note}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
