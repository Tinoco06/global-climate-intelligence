import { useEffect, useMemo, useRef } from 'react';
import type { LoadedPackage, ProductId } from '../types';
import type { Theme } from '../prefs';
import { labelPoint, polygonsOf } from '../domain/labels';
import { recordAt } from '../domain/stats';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { fileKey, mostLikely } from '../domain/outlook';
import { fmtNum, fmtPct } from '../domain/format';
import { productTerm } from '../domain/products';
import { rampStops } from '../domain/spiRamp';
import { useI18n, type I18n } from '../i18n';
import { colorAt } from './fields';
import { useHoverDept, type HoverStore } from './hover';
import { LabelPlacer, type DeptName, type LabelRules } from './LabelPlacer';
import { inkOver, nameLines, veiled, type Ink } from './labelText';
import type { MapEngine } from './MapEngine';
import type { MapOptions } from './options';
import { MAP_PALETTES } from './palette';
import { panesFor } from './panes';
import { PLACE_NAMES } from './placeNames';
import { COMPARE_SIDES, type MapView, type Side } from './types';

interface Props {
  engine: MapEngine;
  pkg: LoadedPackage;
  view: MapView;
  options: MapOptions;
  theme: Theme;
  region: string;
  corridorIds: readonly string[] | null;
  /** veil over the departments out of focus, 0–1 */
  veil: number;
  divider: number;
  hover: HoverStore;
  /** the map is on screen: before that its names take no focus */
  shown: boolean;
  onSelect: (id: string) => void;
}

interface Anchor extends DeptName {
  name: string;
}

/** Below this area a department is a group of islands: its name is wider than its land. */
const ISLAND_KM2 = 1000;

function anchorsOf(boundaries: LoadedPackage['boundaries']): Anchor[] {
  return boundaries.features
    .filter((f) => f.properties.level === 'department')
    .map((f) => ({ id: f.properties.id, name: f.properties.name, at: labelPoint(polygonsOf(f.geometry)), area: f.properties.area_km2 }));
}

/** What the map says about a department, in words: the accessible text of its name. */
function summaryOf(pkg: LoadedPackage, view: MapView, id: string, { t, classNames, locale }: I18n): string {
  if (view.mode === 'outlook') {
    const { source, variable, target } = view.outlook;
    const { scenario, prob } = mostLikely(pkg.outlook?.files[fileKey(source, variable, target)]?.regions[id]);
    if (prob === null) return t.outlook.noForecast;
    return scenario === null ? t.outlook.noTilt : t.outlook.mostLikely(t.outlook.scenarioWord[variable][scenario], `${Math.round(prob)} %`);
  }
  const line = (product: ProductId) => {
    const record = recordAt(pkg.stats[product], id, view.date).record;
    const cls = classOf(record?.mean ?? null, pkg.catalog.legend);
    if (!record || !cls) return t.map.deptLabelNoData;
    const share = fmtPct(record.share_le_minus1, 0);
    return `${fmtNum(record.mean) ?? ''}, ${classLabel(cls, classNames, locale)}${share ? `; ${t.tooltip.shareDry(share)}` : ''}`;
  };
  if (view.mode === 'spi') return line(view.product);
  return [COMPARE_SIDES.left, COMPARE_SIDES.right].map((p) => `${productTerm(p)}: ${line(p)}`).join('. ');
}

/** Dark or light text for a department's name, from the colour the map draws under it. */
function inksFor({ engine, pkg, view, options, theme, region, corridorIds, veil }: Props, anchors: readonly Anchor[]): LabelRules['inks'] {
  const panes = panesFor(pkg, view);
  const stops = rampStops(pkg.catalog.legend);
  const pal = MAP_PALETTES[theme];
  const focused = corridorIds ?? (region === 'HN' ? null : [region]);
  const ink = (side: Side, a: Anchor): Ink => {
    // the data is drawn on land only: a name wider than its islands, or off the coast, reads against the sea
    if (a.area < ISLAND_KM2 || !engine.isInside(a.at[0], a.at[1])) return inkOver(pal.ocean);
    const pane = panes[side];
    const field = pane && engine.field(pane.field);
    const data = (field && colorAt(field, pane.layer, a.at, options.render, stops)) ?? pal.noData;
    return inkOver(veiled(veiled(pal.land, data, options.opacity), pal.mask, focused && !focused.includes(a.id) ? veil : 0));
  };
  const other: Side = view.mode === 'compare' ? 'right' : 'left';
  return new Map(anchors.map((a) => [a.id, { left: ink('left', a), right: ink(other, a) }]));
}

/**
 * Names over the map, as interface elements (ADR-0005: no glyphs or symbol layers): the departments, each a button
 * that selects it and whose accessible name says what the map shows there, and quiet names of the neighbouring
 * countries and seas. The pointer goes through them to the map, so what lights up is always what a click selects.
 */
export function MapLabels(props: Props) {
  const { engine, pkg, view, options, theme, region, corridorIds, veil, divider, hover, shown, onSelect } = props;
  const i18n = useI18n();
  const { t } = i18n;
  const root = useRef<HTMLDivElement | null>(null);
  const placer = useRef<LabelPlacer | null>(null);
  const hovered = useHoverDept(hover);

  // the boundaries are the same in every year: another year does not search the anchors again
  const anchors = useMemo(() => anchorsOf(pkg.boundaries), [pkg.boundaries]);
  const summaries = useMemo(() => new Map(anchors.map((a) => [a.id, summaryOf(pkg, view, a.id, i18n)])), [anchors, pkg, view, i18n]);
  const focused = useMemo(() => new Set(corridorIds ?? (region === 'HN' ? [] : [region])), [corridorIds, region]);
  const rules = useMemo<LabelRules>(
    () => ({ departments: anchors, places: PLACE_NAMES, forced: focused, inks: inksFor(props, anchors), divider: null }),
    // the inputs of inksFor, one by one: the divider moves too often to recompute them
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [anchors, focused, engine, pkg, view, options.render, options.opacity, theme, region, corridorIds, veil],
  );
  const split = view.mode === 'compare' ? divider : null;
  const latest = useRef({ rules, split });
  latest.current = { rules, split };

  useEffect(() => {
    if (!root.current) return;
    const p = new LabelPlacer(engine.map, root.current, { ...latest.current.rules, divider: latest.current.split });
    placer.current = p;
    return () => {
      p.dispose();
      placer.current = null;
    };
  }, [engine]);
  useEffect(() => placer.current?.setRules({ ...rules, divider: latest.current.split }), [rules, i18n]);
  useEffect(() => placer.current?.setDivider(split), [split]);

  return (
    <div className="mlabels" ref={root} inert={!shown} data-focus={focused.size > 0 ? '' : undefined}>
      <div aria-hidden="true">
        {PLACE_NAMES.map((p) => (
          <span key={p.id} className="mlabel">
            <span data-name={p.id} data-hidden="" className={`plabel plabel-${p.kind}`}>
              {nameLines(t.map.places[p.id], 13).join('\n')}
            </span>
          </span>
        ))}
      </div>
      <div role="group" aria-label={t.scope.listAria}>
        {anchors.map((a) => (
          <span key={a.id} className="mlabel">
            <button
              type="button"
              data-name={a.id}
              className={`dlabel${focused.has(a.id) ? ' is-selected' : ''}${hovered === a.id ? ' is-hover' : ''}`}
              aria-label={t.map.deptLabelAria(a.name, summaries.get(a.id) ?? t.map.deptLabelNoData)}
              aria-pressed={a.id === region}
              onFocus={() => engine.highlight(a.id)}
              onBlur={() => engine.highlight(null)}
              onClick={() => onSelect(a.id)}
            >
              {nameLines(a.name).join('\n')}
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
