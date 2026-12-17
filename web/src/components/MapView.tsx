import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { LoadedPackage, OutlookSourceId, OutlookVar, ProductId } from '../types';
import { OUTLOOK_SOURCES } from '../types';
import { PRODUCT_IDS } from '../types';
import { fmtNum } from '../domain/format';
import { classesFor } from '../domain/cells';
import { Legend } from './Legend';
import { OutlookLegend } from './OutlookLegend';
import { classColors, fileKey, mostLikely, NO_FORECAST, outlookClass } from '../domain/outlook';
import { PinnedCell, cellClass, cellValue, classText } from './CellInfo';
import { es } from '../i18n/es';

// Bundle the worker with the app so it is served from our own origin (dev and build).
maplibregl.setWorkerUrl(workerUrl);

export const HONDURAS_BOUNDS: [number, number, number, number] = [-89.4, 12.9, -83.1, 16.6];

// Map palette: only the data carries colour; geography is drawn in the interface's navy and white.
const MAP = {
  background: '#e2e7eb',
  navy: '#0e2841',
  deptLine: '#ffffff',
} as const;

type Pos = [number, number];
function* coords(g: unknown): Generator<Pos> {
  if (Array.isArray(g)) {
    if (typeof g[0] === 'number') yield g as unknown as Pos;
    else for (const x of g) yield* coords(x);
  }
}

export function regionBounds(pkg: LoadedPackage, regionId: string): [number, number, number, number] {
  if (regionId === 'HN') return HONDURAS_BOUNDS;
  const f = pkg.boundaries.features.find((x) => x.properties.id === regionId);
  if (!f) return HONDURAS_BOUNDS;
  let w = 180, s = 90, e = -180, n = -90;
  for (const [lon, lat] of coords((f.geometry as { coordinates: unknown }).coordinates)) {
    w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat);
  }
  return [w, s, e, n];
}

interface Props {
  pkg: LoadedPackage;
  product: ProductId;
  date: string;
  region: string;
  cellId: number | null;
  /** Increment `n` to ask the map to fit the region (used for UI-driven selection, not map clicks). */
  fitRequest: { region: string; n: number };
  onSelectRegion: (id: string) => void;
  onSelectCell: (id: number | null) => void;
  /** When set, the map shows this seasonal outlook instead of the drought indicator cells. */
  outlook?: { source: OutlookSourceId; variable: OutlookVar } | null;
}

interface Hover {
  x: number;
  y: number;
  dept: string | null;
  cell: number | null;
  /** outlook cell under the pointer (outlook mode only) */
  ocell?: number | null;
}

export function MapView({ pkg, product, date, region, cellId, fitRequest, onSelectRegion, onSelectCell, outlook = null }: Props) {
  const container = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<Hover | null>(null);
  const cb = useRef({ onSelectRegion, onSelectCell, product, outlook });
  cb.current = { onSelectRegion, onSelectCell, product, outlook };
  const legend = pkg.catalog.legend;
  const deptNames = useMemo(
    () => new Map(pkg.catalog.regions.map((r) => [r.id, r.name] as const)),
    [pkg],
  );

  const classes = useMemo(() => classesFor(pkg, product, date), [pkg, product, date]);

  // ---- create the map once. Style: background + local GeoJSON only; no glyphs, sprites, tiles or symbol layers.
  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: {
        version: 8,
        sources: {},
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': MAP.background } }],
      },
      bounds: HONDURAS_BOUNDS,
      fitBoundsOptions: { padding: { top: 28, bottom: 36, left: 28, right: 28 } },
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      maxBounds: [-93, 10.5, -79.5, 19.5],
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 110 }), 'bottom-left');
    mapRef.current = map;

    map.on('load', () => {
      const cellColor: unknown[] = ['match', ['coalesce', ['feature-state', 'c'], -1]];
      legend.classes.forEach((c, i) => cellColor.push(i, c.color));
      cellColor.push(legend.no_data_color);

      for (const p of PRODUCT_IDS) {
        map.addSource(`cells-${p}`, { type: 'geojson', data: pkg.cells[p] as never });
        map.addLayer({
          id: `cells-${p}`,
          type: 'fill',
          source: `cells-${p}`,
          layout: { visibility: p === cb.current.product ? 'visible' : 'none' },
          paint: { 'fill-color': cellColor as never, 'fill-antialias': false },
        });
      }
      for (const s of OUTLOOK_SOURCES) {
        const fc = pkg.outlook?.cells[s];
        if (!fc) continue;
        map.addSource(`ol-${s}`, { type: 'geojson', data: fc as never });
        map.addLayer({
          id: `ol-${s}`,
          type: 'fill',
          source: `ol-${s}`,
          layout: { visibility: 'none' },
          paint: { 'fill-color': NO_FORECAST, 'fill-opacity': 0.92, 'fill-outline-color': 'rgba(14,40,65,0.25)' },
        });
      }
      map.addSource('boundaries', { type: 'geojson', data: pkg.boundaries as never });
      const dept = ['==', ['get', 'level'], 'department'];
      map.addLayer({ id: 'dept-fill', type: 'fill', source: 'boundaries', filter: dept as never, paint: { 'fill-color': '#000', 'fill-opacity': 0.003 } });
      map.addLayer({
        id: 'dept-line',
        type: 'line',
        source: 'boundaries',
        filter: dept as never,
        layout: { 'line-join': 'round' },
        paint: { 'line-color': MAP.deptLine, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 9, 1.6], 'line-opacity': 0.95 },
      });
      map.addLayer({
        id: 'country-line',
        type: 'line',
        source: 'boundaries',
        filter: ['==', ['get', 'level'], 'country'],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': MAP.navy, 'line-width': 1.6 },
      });
      map.addLayer({
        id: 'hover-line',
        type: 'line',
        source: 'boundaries',
        filter: ['==', ['get', 'id'], ''],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': MAP.navy, 'line-width': 1.8, 'line-opacity': 0.75 },
      });
      map.addLayer({
        id: 'selected-halo',
        type: 'line',
        source: 'boundaries',
        filter: ['==', ['get', 'id'], ''],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 6 },
      });
      map.addLayer({
        id: 'selected-line',
        type: 'line',
        source: 'boundaries',
        filter: ['==', ['get', 'id'], ''],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': MAP.navy, 'line-width': 2.8 },
      });
      map.addSource('cell-sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'cell-sel-halo', type: 'line', source: 'cell-sel', paint: { 'line-color': '#ffffff', 'line-width': 4 } });
      map.addLayer({ id: 'cell-sel-line', type: 'line', source: 'cell-sel', paint: { 'line-color': MAP.navy, 'line-width': 2 } });
      setReady(true);
    });

    map.on('click', (e) => {
      const q = (layers: string[]) => map.queryRenderedFeatures(e.point, { layers });
      const id = q(['dept-fill'])[0]?.properties?.id;
      if (typeof id === 'string') cb.current.onSelectRegion(id);
      if (cb.current.outlook) return; // outlook mode: no drought-indicator cell to pin
      const cid = q([`cells-${cb.current.product}`])[0]?.properties?.cell_id;
      cb.current.onSelectCell(typeof cid === 'number' ? cid : null);
    });

    let frame = 0;
    map.on('mousemove', (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const d = map.queryRenderedFeatures(e.point, { layers: ['dept-fill'] })[0]?.properties?.id;
        const olc = cb.current.outlook;
        const layer = olc ? `ol-${olc.source}` : `cells-${cb.current.product}`;
        const c = map.getLayer(layer) ? map.queryRenderedFeatures(e.point, { layers: [layer] })[0]?.properties?.cell_id : undefined;
        const deptId = typeof d === 'string' ? d : null;
        const hit = typeof c === 'number' ? c : null;
        const cell = olc ? null : hit;
        const ocell = olc ? hit : null;
        map.getCanvas().style.cursor = deptId ? 'pointer' : '';
        map.setFilter('hover-line', ['==', ['get', 'id'], deptId ?? ''] as never);
        setHover(deptId || hit !== null ? { x: e.point.x, y: e.point.y, dept: deptId, cell, ocell } : null);
      });
    });
    map.on('mouseout', () => {
      cancelAnimationFrame(frame);
      map.setFilter('hover-line', ['==', ['get', 'id'], ''] as never);
      setHover(null);
    });

    return () => {
      cancelAnimationFrame(frame);
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
    // Created once for a loaded package.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pkg]);

  // ---- which layer is visible: drought-indicator cells of one product, or one seasonal outlook
  const olSource = outlook?.source ?? null;
  const olVar = outlook?.variable ?? null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const p of PRODUCT_IDS) map.setLayoutProperty(`cells-${p}`, 'visibility', !olSource && p === product ? 'visible' : 'none');
    for (const s of OUTLOOK_SOURCES) {
      if (map.getLayer(`ol-${s}`)) map.setLayoutProperty(`ol-${s}`, 'visibility', olSource === s ? 'visible' : 'none');
    }
  }, [ready, product, olSource]);

  // ---- outlook colours: class per cell (feature-state) and the ramp of the chosen variable
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !olSource || !olVar) return;
    const file = pkg.outlook?.files[fileKey(olSource, olVar)];
    if (!file || !map.getLayer(`ol-${olSource}`)) return;
    const colors = classColors(olVar);
    const expr: unknown[] = ['match', ['coalesce', ['feature-state', 'k'], -1]];
    colors.forEach((c, i) => expr.push(i, c));
    expr.push(NO_FORECAST);
    map.setPaintProperty(`ol-${olSource}`, 'fill-color', expr as never);
    for (const cell of file.cells) map.setFeatureState({ source: `ol-${olSource}`, id: cell.id }, { k: outlookClass(cell) });
  }, [ready, olSource, olVar, pkg]);

  // ---- colours via feature-state (no GeoJSON re-parse on date change)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const source = `cells-${product}`;
    for (let i = 0; i < classes.length; i++) map.setFeatureState({ source, id: i }, { c: classes[i] });
  }, [ready, product, classes]);

  // ---- selected region highlight
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const f: unknown[] = ['==', ['get', 'id'], region === 'HN' ? '' : region];
    map.setFilter('selected-halo', f as never);
    map.setFilter('selected-line', f as never);
  }, [ready, region]);

  // ---- selected cell outline
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const src = map.getSource('cell-sel') as maplibregl.GeoJSONSource | undefined;
    const feat = cellId === null ? undefined : pkg.cells[product].features[cellId];
    src?.setData({ type: 'FeatureCollection', features: feat ? [feat as never] : [] });
  }, [ready, cellId, product, pkg]);

  // ---- fit on UI-driven region changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || fitRequest.n === 0) return;
    const [w, s, e, n] = regionBounds(pkg, fitRequest.region);
    map.fitBounds([[w, s], [e, n]], { padding: { top: 56, bottom: 56, left: 56, right: 56 }, duration: 350 });
  }, [ready, fitRequest, pkg]);

  // Keep the map canvas in step with layout changes (panel width differs between views).
  useEffect(() => {
    const el = container.current;
    const map = mapRef.current;
    if (!el || !map) return;
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);

  return (
    <div className="map-wrap">
      <div ref={container} className="map" role="region" aria-label={es.map.aria} />
      <p className="sr-only">{es.map.keyboardHint}</p>
      {hover && (
        <MapTooltip
          pkg={pkg}
          product={product}
          date={date}
          hover={hover}
          deptName={hover.dept ? deptNames.get(hover.dept) ?? hover.dept : null}
          outlook={outlook}
          flipX={hover.x > (container.current?.clientWidth ?? 0) - 290}
          flipY={hover.y > (container.current?.clientHeight ?? 0) - 150}
        />
      )}
      {cellId !== null && !outlook && (
        <PinnedCell pkg={pkg} product={product} date={date} cellId={cellId} onClose={() => onSelectCell(null)} />
      )}
      <div className="map-legend-slot">
        {outlook ? <OutlookLegend variable={outlook.variable} /> : <Legend legend={legend} />}
      </div>
    </div>
  );
}

interface TipProps {
  pkg: LoadedPackage;
  product: ProductId;
  date: string;
  hover: Hover;
  deptName: string | null;
  flipX: boolean;
  flipY: boolean;
  outlook: { source: OutlookSourceId; variable: OutlookVar } | null;
}

function MapTooltip({ pkg, product, date, hover, deptName, flipX, flipY, outlook }: TipProps) {
  const ocell =
    outlook && hover.ocell !== null && hover.ocell !== undefined
      ? pkg.outlook?.files[fileKey(outlook.source, outlook.variable)]?.cells[hover.ocell]
      : undefined;
  const value = hover.cell === null ? null : cellValue(pkg, product, date, hover.cell);
  const cls = hover.cell === null ? null : cellClass(pkg, product, date, hover.cell);
  const text = fmtNum(value, 3);
  return (
    <div
      className="maptip"
      style={{
        transform: `translate(${hover.x + (flipX ? -16 : 16)}px, ${hover.y + (flipY ? -16 : 16)}px) translate(${flipX ? '-100%' : '0'}, ${flipY ? '-100%' : '0'})`,
      }}
      aria-hidden="true"
    >
      <div className="maptip-place">{deptName ?? es.tooltip.outside}</div>
      {outlook && ocell && <OutlookTip cell={ocell} variable={outlook.variable} />}
      {!outlook && hover.cell !== null && (
        <>
          <div className="maptip-value">
            <span className="swatch" style={{ background: cls?.color ?? pkg.catalog.legend.no_data_color }} />
            <span className="num">{text ?? es.common.noData}</span>
            <span className="maptip-unit">{es.tooltip.spi}</span>
          </div>
          <div className="maptip-class">{classText(pkg, cls)}</div>
        </>
      )}
      {hover.dept && <div className="maptip-hint">{es.tooltip.clickHint}</div>}
    </div>
  );
}

function OutlookTip({ cell, variable }: { cell: { below: number | null; normal: number | null; above: number | null; dominant: unknown }; variable: OutlookVar }) {
  const p = (v: number | null) => (v === null ? '—' : `${Math.round(v)} %`);
  if (cell.below === null) return <div className="maptip-class">{es.outlook.noForecast}</div>;
  const ml = mostLikely(cell as never);
  return (
    <>
      <div className="maptip-class">
        {ml.scenario
          ? es.outlook.mostLikely(es.outlook.scenarioWord[variable][ml.scenario], p(ml.prob))
          : es.outlook.noTilt}
      </div>
      <div className="maptip-hint">{es.outlook.tipProbs(p(cell.below), p(cell.normal), p(cell.above))}</div>
    </>
  );
}
