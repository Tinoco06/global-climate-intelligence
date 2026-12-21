import { useId } from 'react';
import type { LoadedPackage, ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import type { Selection, ViewId } from '../state';
import { recordAt } from '../domain/stats';
import { corridorRegions } from '../domain/scope';
import { fileKey, mostLikely, seasonOf } from '../domain/outlook';
import { formatDateLong, formatSeason, productOf } from '../domain/dates';
import { fmtPct } from '../domain/format';
import { productBasis, productTermTagged } from '../domain/products';
import { CountUp } from '../components/CountUp';
import { InfoTip } from '../components/InfoTip';
import { Icon } from '../components/Icon';
import { useI18n } from '../i18n';
import { nameOf, type OutlookChoice } from './common';

interface Props {
  pkg: LoadedPackage;
  sel: Selection;
  view: ViewId;
  outlook: OutlookChoice;
  /** product-switch notice (the requested date did not exist in the other source) */
  notice: string | null;
  onDismissNotice: () => void;
}

/** A date or a season wraps as one unit, so a line never ends between the day and its month. */
const together = (s: string) => s.replace(/ /g, '\u00a0');

/**
 * Share of a region's valid area with SPI-3 ≤ −1, counted up when it changes; null stays "no data". The raw engine
 * value is formatted once, so the headline and the key-figure tables always round it the same way. The counting is
 * for the eye only: assistive technology hears the final figure, once (CountUp).
 */
function Share({ value }: { value: number | null }) {
  const { t } = useI18n();
  return <CountUp className="num" value={value} format={(v) => fmtPct(v, 0) ?? ''} noData={t.common.noData} />;
}

/** "Already happened" plus one coverage chip per product shown, each with its own last date. */
function ObservedChips({ pkg, products }: { pkg: LoadedPackage; products: readonly ProductId[] }) {
  const { t, locale } = useI18n();
  return (
    <ul className="readout-chips">
      <li className="chip chip-observed">
        <span className="chip-dot" aria-hidden="true" />
        {t.situation.observed}
        <InfoTip id="historical" />
      </li>
      {products.map((id) => {
        const last = formatDateLong(productOf(pkg.catalog, id).coverage.last, locale);
        return (
          <li key={id} className="chip">
            {t.situation.partialChip(last, productTermTagged(pkg.catalog, id))}
            <InfoTip id="partial" vars={{ fecha: last }} />
          </li>
        );
      })}
    </ul>
  );
}

function SpiReadout({ pkg, sel }: { pkg: LoadedPackage; sel: Selection }) {
  const { t, locale } = useI18n();
  const region = pkg.catalog.regions.find((r) => r.id === sel.region);
  const name = region?.name ?? sel.region;
  const { record } = recordAt(pkg.stats[sel.product], sel.region, sel.date);
  const share = record?.share_le_minus1 ?? null;
  const valid = record && record.valid_area_fraction < 0.995 ? fmtPct(record.valid_area_fraction, 0) : null;
  const headline =
    share === null ? (
      t.situation.headlineNone(name)
    ) : (
      <HeadlineWithShare
        text={region?.level === 'department' ? t.situation.headlineDept('\u0000', name) : t.situation.headlineCountry('\u0000', name)}
        share={share}
      />
    );
  return (
    <>
      <h1 className="readout-headline">{headline}</h1>
      <p className="readout-basis">
        {t.situation.basis(productBasis(sel.product, locale), productTermTagged(pkg.catalog, sel.product), together(formatDateLong(sel.date, locale)))}
        {valid ? ` ${t.situation.validOnly(valid)}` : ''}
        <InfoTip id="spi3" />
      </p>
      <ObservedChips pkg={pkg} products={[sel.product]} />
    </>
  );
}

/** The headline sentence with its share animated in place; the sentence itself comes whole from the dictionary. */
function HeadlineWithShare({ text, share }: { text: string; share: number }) {
  const [before, after] = text.split('\u0000');
  return (
    <>
      {before}
      <Share value={share} />
      {after}
    </>
  );
}

/**
 * Each demonstration department with its own share, under the one label they share (the same label as the panel's
 * key figures). Never a combined corridor figure: there is no approved corridor boundary (ADR-0018).
 */
function CorridorReadout({ pkg, sel }: { pkg: LoadedPackage; sel: Selection }) {
  const { t, locale } = useI18n();
  const regions = corridorRegions(pkg.catalog);
  const labelId = useId();
  return (
    <>
      <h1 className="readout-headline readout-headline-sm">{t.situation.corridorTitle}</h1>
      <p className="readout-rows-label" id={labelId}>
        {t.stats.shareLe1}
      </p>
      <ul className="readout-rows" aria-labelledby={labelId}>
        {regions.map((r) => {
          const share = recordAt(pkg.stats[sel.product], r.id, sel.date).record?.share_le_minus1 ?? null;
          return (
            <li key={r.id}>
              <span className="readout-row-name">{r.name}</span>
              {share === null ? <span className="readout-row-none">{t.common.noData}</span> : <span className="readout-row-value"><Share value={share} /></span>}
            </li>
          );
        })}
      </ul>
      <p className="readout-basis">
        {t.situation.corridorBasis(productBasis(sel.product, locale), productTermTagged(pkg.catalog, sel.product), together(formatDateLong(sel.date, locale)))}
      </p>
      <ObservedChips pkg={pkg} products={[sel.product]} />
    </>
  );
}

function OutlookReadout({ pkg, sel, outlook }: { pkg: LoadedPackage; sel: Selection; outlook: OutlookChoice }) {
  const { t, locale } = useI18n();
  const valid = seasonOf(pkg.outlook, outlook.target)?.valid;
  const name = nameOf(pkg, sel.region);
  const season = valid ? together(formatSeason(valid.from, valid.to, locale)) : '';
  const file = pkg.outlook?.files[fileKey(outlook.source, outlook.variable, outlook.target)];
  const ml = mostLikely(file?.regions[sel.region]);
  const headline =
    ml.prob === null
      ? t.situation.outlookNone(name)
      : ml.scenario === null
        ? t.situation.outlookNoTilt(name)
        : t.situation.outlookHeadline(name, t.outlook.scenarioWord[outlook.variable][ml.scenario], `${Math.round(ml.prob)} %`);
  return (
    <>
      <h1 className="readout-headline">{headline}</h1>
      <p className="readout-basis">
        {t.situation.outlookBasis(season, `${t.outlook.sourceShort[outlook.source]}, ${t.outlook.sourceKind[outlook.source]}`)}
        <InfoTip id="seasonalForecast" />
      </p>
      <ul className="readout-chips">
        <li className="chip chip-forecast">
          <span className="chip-dot" aria-hidden="true" />
          {t.situation.forecast}
        </li>
        <li className="chip">{t.outlook[outlook.variable]}</li>
      </ul>
    </>
  );
}

/**
 * The first reading over the map: what is happening, in one sentence, with its basis and the nature of the data
 * (observed or forecast). Its content follows the view.
 */
export function Readout({ pkg, sel, view, outlook, notice, onDismissNotice }: Props) {
  const { t, locale } = useI18n();
  let body;
  if (view === 'territory') body = <CorridorReadout pkg={pkg} sel={sel} />;
  else if (view === 'outlook' && pkg.outlook) body = <OutlookReadout pkg={pkg} sel={sel} outlook={outlook} />;
  else if (view === 'compare')
    body = (
      <>
        <h1 className="readout-headline readout-headline-sm">{t.situation.compareTitle}</h1>
        <p className="readout-basis">{t.situation.compareBasis(together(formatDateLong(sel.date, locale)))}</p>
        <ObservedChips pkg={pkg} products={PRODUCT_IDS} />
      </>
    );
  else if (view === 'intelligence')
    body = (
      <>
        <h1 className="readout-headline readout-headline-sm">{t.situation.intelligenceTitle}</h1>
        <p className="readout-basis">{t.situation.intelligenceBasis}</p>
        <ul className="readout-chips">
          <li className="chip chip-offline">
            <Icon name="offline" className="icon icon-sm" />
            {t.assistant.offline}
          </li>
        </ul>
      </>
    );
  else if (view === 'sources')
    body = (
      <>
        <h1 className="readout-headline readout-headline-sm">{t.situation.sourcesTitle}</h1>
        <p className="readout-basis">{t.situation.sourcesBasis(pkg.manifest.package_id)}</p>
      </>
    );
  else body = <SpiReadout pkg={pkg} sel={sel} />;

  return (
    <section className="readout" aria-label={t.situation.aria} data-avoid="left">
      {body}
      {notice && (
        <p className="note note-warn readout-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="icon-btn icon-btn-sm" onClick={onDismissNotice} aria-label={t.common.close}>
            <Icon name="close" className="icon icon-sm" />
          </button>
        </p>
      )}
    </section>
  );
}
