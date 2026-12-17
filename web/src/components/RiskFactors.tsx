import type { LoadedPackage, OutlookSourceId, OutlookVar, ProductId } from '../types';
import { OUTLOOK_SOURCES, PRODUCT_IDS } from '../types';
import type { Selection } from '../state';
import { fileKey, mostLikely } from '../domain/outlook';
import { formatDateLong, productDates } from '../domain/dates';
import { recordAt } from '../domain/stats';
import { classOf } from '../domain/legend';
import { className } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { productPlain } from '../domain/products';
import { glossary } from '../i18n/glossary';
import { es } from '../i18n/es';

type FactorId = keyof typeof es.risks.factors;

/**
 * Transition from precipitation to productive-risk assessment: which factors have verified data, and the
 * selected region's facts side by side. Nothing is combined into a score and no recommendation is produced.
 */
export function RiskFactors({ pkg, sel }: { pkg: LoadedPackage; sel: Selection }) {
  const hasOutlook = pkg.outlook !== null;
  const status: Record<FactorId, boolean> = {
    pastRain: true,
    futureRain: hasOutlook,
    futureTemp: hasOutlook,
    pastTemp: false,
    soil: false,
    crops: false,
    livestock: false,
    water: false,
    advice: false,
  };
  const region = pkg.catalog.regions.find((r) => r.id === sel.region);
  const name = region?.name ?? sel.region;

  const past = (p: ProductId) => {
    const dates = productDates(pkg.catalog, p);
    const d = dates[dates.length - 1] ?? '';
    const rec = recordAt(pkg.stats[p], sel.region, d).record;
    const cls = classOf(rec?.mean ?? null, pkg.catalog.legend);
    if (!rec || !cls) return es.common.noData;
    return es.risks.pastValue(className(cls), fmtNum(rec.mean) ?? '', productPlain(p), formatDateLong(d));
  };
  const future = (s: OutlookSourceId, v: OutlookVar) => {
    const r = pkg.outlook?.files[fileKey(s, v)]?.regions[sel.region];
    const ml = mostLikely(r);
    if (ml.prob === null) return es.outlook.noForecast;
    if (ml.scenario === null) return es.outlook.noTilt;
    return `${es.outlook.short[v][ml.scenario]} (${Math.round(ml.prob)} %)`;
  };

  return (
    <>
      <section className="section" aria-labelledby="rf-t">
        <h3 id="rf-t" className="section-title">
          {es.risks.factorsTitle}
        </h3>
        <p className="fineprint">{es.risks.factorsIntro}</p>
        <ul className="factors">
          {(Object.keys(status) as FactorId[]).map((f) => (
            <li key={f} className={status[f] ? 'factor ok' : 'factor no'}>
              <span className="factor-mark" aria-hidden="true">
                {status[f] ? '✓' : '—'}
              </span>
              <span className="factor-body">
                <span className="factor-name">{es.risks.factors[f].name}</span>
                <span className="factor-note">{es.risks.factors[f].note}</span>
              </span>
              <span className="factor-state">{status[f] ? es.risks.available : es.risks.missing}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="section" aria-labelledby="rr-t">
        <h3 id="rr-t" className="section-title">
          {es.risks.readingTitle(name)}
        </h3>
        <dl className="reading">
          <div>
            <dt>{es.risks.readingPast}</dt>
            {PRODUCT_IDS.map((p) => (
              <dd key={p}>{past(p)}</dd>
            ))}
          </div>
          {hasOutlook && (
            <>
              <div>
                <dt>{es.risks.readingRain}</dt>
                {OUTLOOK_SOURCES.map((s) => (
                  <dd key={s}>
                    <span className="reading-src">{glossary[s].plain}:</span> {future(s, 'precip')}
                  </dd>
                ))}
              </div>
              <div>
                <dt>{es.risks.readingTemp}</dt>
                {OUTLOOK_SOURCES.map((s) => (
                  <dd key={s}>
                    <span className="reading-src">{glossary[s].plain}:</span> {future(s, 'temp')}
                  </dd>
                ))}
              </div>
            </>
          )}
        </dl>
        <p className="fineprint">{es.risks.readingNote}</p>
      </section>
    </>
  );
}
