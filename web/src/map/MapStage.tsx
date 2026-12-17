import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { LoadedPackage, OutlookSourceId, OutlookVar, ProductId } from '../types';
import { OUTLOOK_SOURCES, PRODUCT_IDS } from '../types';
import type { Theme } from '../prefs';
import { classesFor } from '../domain/cells';
import { fileKey, outlookClass } from '../domain/outlook';
import { HONDURAS_BOUNDS, MAP_MAX_BOUNDS, regionBounds, unionBounds, type Bbox } from '../domain/scope';
import { MOTION } from '../motion';
import { useReducedMotion } from '../hooks/useMediaQuery';
import { useT } from '../i18n';
import { MAP_PALETTES } from './palette';
import { paddingFor, type Side } from './geometry';
import {
  applyPalette,
  baseStyle,
  buildStyle,
  cellLayer,
  CellBuffers,
  idFilter,
  maskFilter,
  NONE_FILTER,
  outlookColorExpr,
  outlookLayer,
} from './layers';
import { DeptLabels } from './DeptLabels';
import { MapTooltip, type Hover } from './MapTooltip';
import { CompareSwipe } from './CompareSwipe';
import { PinnedCell } from './PinnedCell';
import { MapTools } from './MapTools';

// Bundle the worker with the app so it is served from our own origin (dev and build).
maplibregl.setWorkerUrl(workerUrl);

export type MapMode = 'spi' | 'outlook' | 'compare';

export interface CameraRequest {
  /** 'HN', 'corridor' or a department id */
  target: string;
  /** bump to ask for a new camera move; 0 is the opening flight */
  n: number;
}

export interface MapOptions {
  /** opacity of the data layer, 0.35–1 */
  opacity: number;
  labels: boolean;
  graticule: boolean;
}

export interface OutlookChoice {
  source: OutlookSourceId;
  variable: OutlookVar;
}

interface Props {
  pkg: LoadedPackage;
  theme: Theme;
  mode: MapMode;
  product: ProductId;
  date: string;
  region: string;
  /** Dry Corridor focus: the departments kept in light; null when the mode is off */
  corridorIds: readonly string[] | null;
  cellId: number | null;
  outlook: OutlookChoice;
  options: MapOptions;
  onOptions: (o: MapOptions) => void;
  camera: CameraRequest;
  divider: number;
  onDivider: (x: number) => void;
  onSelectRegion: (id: string) => void;
  onSelectCell: (id: number | null) => void;
  /** element holding the floating chrome, marked with data-obstruct="top|bottom|left|right" */
  chromeRoot: RefObject<HTMLElement | null>;
  onMap?: (map: maplibregl.Map | null) => void;
}

const SIDES: readonly Side[] = ['top', 'bottom', 'left', 'right'];

/** Camera padding measured from the chrome that floats over the map. */
function measurePadding(map: maplibregl.Map, root: HTMLElement | null): maplibregl.PaddingOptions {
  const mapRect = map.getContainer().getBoundingClientRect();
  const items = root
    ? [...root.querySelectorAll<HTMLElement>('[data-obstruct]')].flatMap((el) => {
        const side = el.dataset.obstruct as Side;
        return SIDES.includes(side) ? [{ side, rect: el.getBoundingClientRect() }] : [];
      })
    : [];
  return paddingFor(mapRect, items, 20);
}

function cameraBounds(pkg: LoadedPackage, target: string, corridorIds: readonly string[] | null): Bbox {
  if (target === 'corridor' && corridorIds?.length) return unionBounds(corridorIds.map((id) => regionBounds(pkg.boundaries, id)));
  return regionBounds(pkg.boundaries, target);
}

const toLngLat = (b: Bbox): maplibregl.LngLatBoundsLike => [
  [b[0], b[1]],
  [b[2], b[3]],
];

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * The map: full-bleed, local data only. Cells are coloured by the engine classes through feature-state and two
 * buffers cross-fade between observation dates; the outlook, the compare slider, labels, tooltip and the pinned
 * cell sit on top.
 */
export function MapStage(props: Props) {
  const t = useT();
  const reduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [mapB, setMapB] = useState<maplibregl.Map | null>(null);
  const buffers = useRef<CellBuffers | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const mapBRef = useRef<maplibregl.Map | null>(null);
  mapBRef.current = mapB;

  const { pkg, theme, mode, product, date, region, corridorIds, cellId, outlook, options, camera } = props;
  const visibleProduct: ProductId | null = mode === 'outlook' ? null : mode === 'compare' ? 'spc03' : product;

  // ---- create the map once per package
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const pal = MAP_PALETTES[latest.current.theme];
    const m = new maplibregl.Map({
      container: el,
      style: baseStyle(pal),
      bounds: reducedRef.current ? HONDURAS_BOUNDS : [-91.6, 11.2, -80.9, 18.6],
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      maxBounds: MAP_MAX_BOUNDS,
      minZoom: 4,
      maxZoom: 11,
    });
    m.touchZoomRotate.disableRotation();
    m.getCanvas().setAttribute('aria-label', t.map.aria);

    m.on('load', () => {
      buildStyle(m, {
        pkg,
        palette: MAP_PALETTES[latest.current.theme],
        products: PRODUCT_IDS,
        outlook: true,
        interactive: true,
        fadeMs: MOTION.layerFade,
      });
      buffers.current = new CellBuffers(m, MOTION.layerFade);
      setMap(m);
      // Opening flight: from the region around Honduras to the country, clear of the chrome.
      requestAnimationFrame(() => {
        const padding = measurePadding(m, latest.current.chromeRoot.current);
        m.fitBounds(toLngLat(HONDURAS_BOUNDS), {
          padding,
          duration: reducedRef.current ? 0 : MOTION.intro,
          easing: easeInOutCubic,
          essential: false,
        });
      });
    });

    m.on('click', (e) => {
      if (!m.getLayer('dept-fill')) return; // the layers arrive with 'load': a click while the map loads selects nothing
      const p = latest.current;
      const dept = m.queryRenderedFeatures(e.point, { layers: ['dept-fill'] })[0]?.properties?.id;
      if (typeof dept !== 'string') return; // outside Honduras nothing is selected
      p.onSelectRegion(dept);
      if (p.mode !== 'spi') return; // a pinned cell belongs to one product: only in the single-source view
      const layers = [cellLayer(p.product, 'a'), cellLayer(p.product, 'b')];
      const cid = m.queryRenderedFeatures(e.point, { layers })[0]?.properties?.cell_id;
      p.onSelectCell(typeof cid === 'number' ? cid : null);
    });

    let frame = 0;
    m.on('mousemove', (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!m.getLayer('dept-fill')) return; // pointer over the map while it loads: no layers to read or filter yet
        const p = latest.current;
        const d = m.queryRenderedFeatures(e.point, { layers: ['dept-fill'] })[0]?.properties?.id;
        const dept = typeof d === 'string' ? d : null;
        const width = m.getContainer().clientWidth;
        const side: 'left' | 'right' = p.mode === 'compare' && e.point.x > p.divider * width ? 'right' : 'left';
        let cell: number | null = null;
        if (!dept) {
          // outside Honduras: no cell values, only the neighbours drawn for context
        } else if (p.mode === 'outlook') {
          const id = m.queryRenderedFeatures(e.point, { layers: [outlookLayer(p.outlook.source)] })[0]?.properties?.cell_id;
          cell = typeof id === 'number' ? id : null;
        } else {
          const prod: ProductId = p.mode === 'compare' ? (side === 'right' ? 'spa03' : 'spc03') : p.product;
          const target = side === 'right' ? mapBRef.current : m;
          const layers = [cellLayer(prod, 'a'), cellLayer(prod, 'b')].filter((l) => target?.getLayer(l));
          const id = target && layers.length ? target.queryRenderedFeatures(e.point, { layers })[0]?.properties?.cell_id : undefined;
          cell = typeof id === 'number' ? id : null;
        }
        m.getCanvas().style.cursor = dept ? 'pointer' : '';
        m.setFilter('hover-line', (dept ? ['==', ['get', 'id'], dept] : NONE_FILTER) as never);
        setHover(dept || cell !== null ? { x: e.point.x, y: e.point.y, dept, cell, side } : null);
      });
    });
    m.on('mouseout', () => {
      cancelAnimationFrame(frame);
      if (m.getLayer('hover-line')) m.setFilter('hover-line', NONE_FILTER as never);
      setHover(null);
    });

    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      buffers.current = null;
      setMap(null);
      m.remove();
    };
    // One map per loaded package; the other inputs are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pkg]);

  useEffect(() => {
    props.onMap?.(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    map?.getCanvas().setAttribute('aria-label', t.map.aria);
  }, [map, t]);

  // ---- theme: geography only, data colours never change
  useEffect(() => {
    if (map) applyPalette(map, MAP_PALETTES[theme]);
  }, [map, theme]);

  useEffect(() => {
    buffers.current?.setFadeMs(reduced ? 0 : MOTION.layerFade);
  }, [map, reduced]);

  // ---- drought-indicator cells: which product is on screen, and which date (cross-faded)
  const shownProduct = useRef<ProductId | null>(null);
  useEffect(() => {
    const b = buffers.current;
    if (!map || !b) return;
    for (const p of PRODUCT_IDS) b.setVisible(p, p === visibleProduct);
    if (!visibleProduct) {
      shownProduct.current = null;
      return;
    }
    const first = shownProduct.current === null;
    const sameProduct = shownProduct.current === visibleProduct;
    const classes = classesFor(pkg, visibleProduct, date);
    if (first && !reduced) b.setFadeMs(MOTION.intro * 0.6);
    // A product switch shows the other source at once: two sources are never blended, even for a moment.
    b.show(visibleProduct, date, classes, options.opacity, !reduced && (first || sameProduct));
    if (first) b.setFadeMs(reduced ? 0 : MOTION.layerFade);
    shownProduct.current = visibleProduct;
    // options.opacity is applied by its own effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, pkg, visibleProduct, date, reduced]);

  useEffect(() => {
    if (map && visibleProduct) buffers.current?.setOpacity(visibleProduct, options.opacity);
  }, [map, visibleProduct, options.opacity]);

  // ---- seasonal outlook: class per cell (feature-state) and the ramp of the chosen variable
  useEffect(() => {
    if (!map) return;
    for (const s of OUTLOOK_SOURCES) {
      if (map.getLayer(outlookLayer(s))) {
        map.setLayoutProperty(outlookLayer(s), 'visibility', mode === 'outlook' && outlook.source === s ? 'visible' : 'none');
      }
    }
    if (mode !== 'outlook') return;
    const layer = outlookLayer(outlook.source);
    const file = pkg.outlook?.files[fileKey(outlook.source, outlook.variable)];
    if (!file || !map.getLayer(layer)) return;
    map.setPaintProperty(layer, 'fill-color', outlookColorExpr(outlook.variable) as never);
    map.setPaintProperty(layer, 'fill-opacity', Math.min(1, options.opacity + 0.04));
    for (const cell of file.cells) map.setFeatureState({ source: layer, id: cell.id }, { k: outlookClass(cell) });
  }, [map, pkg, mode, outlook.source, outlook.variable, options.opacity]);

  useEffect(() => {
    if (map?.getLayer('graticule')) map.setLayoutProperty('graticule', 'visibility', options.graticule ? 'visible' : 'none');
  }, [map, options.graticule]);

  // ---- selection, Dry Corridor focus and pinned cell
  useEffect(() => {
    if (!map) return;
    const ids = corridorIds ? [...corridorIds] : region === 'HN' ? [] : [region];
    map.setFilter('selected-halo', idFilter(ids) as never);
    map.setFilter('selected-line', idFilter(ids) as never);
    map.setFilter('focus-mask', (corridorIds ? maskFilter(corridorIds) : NONE_FILTER) as never);
  }, [map, region, corridorIds]);

  useEffect(() => {
    if (!map) return;
    const src = map.getSource('cell-sel') as maplibregl.GeoJSONSource | undefined;
    const feat = cellId === null || mode !== 'spi' ? undefined : pkg.cells[product].features[cellId];
    src?.setData({ type: 'FeatureCollection', features: feat ? [feat as never] : [] });
  }, [map, cellId, product, mode, pkg]);

  // ---- camera: fly to the requested scope, clear of the chrome
  const flyTo = useCallback(
    (target: string) => {
      if (!map) return;
      const p = latest.current;
      const padding = measurePadding(map, p.chromeRoot.current);
      map.fitBounds(toLngLat(cameraBounds(p.pkg, target, p.corridorIds)), {
        padding,
        duration: reducedRef.current ? 0 : MOTION.fly,
        easing: easeInOutCubic,
        maxZoom: 8.6,
        essential: false,
      });
    },
    [map],
  );

  useEffect(() => {
    if (camera.n > 0) flyTo(camera.target);
  }, [camera, flyTo]);

  const zoomBy = (d: number) => map?.easeTo({ zoom: map.getZoom() + d, duration: reduced ? 0 : 260 });

  return (
    <div className="mapstage">
      <div ref={containerRef} className="mapstage-canvas" />
      <p className="sr-only">{t.map.keyboardHint}</p>
      {mode === 'compare' && map && (
        <CompareSwipe
          pkg={pkg}
          main={map}
          theme={theme}
          date={date}
          opacity={options.opacity}
          graticule={options.graticule}
          divider={props.divider}
          onDivider={props.onDivider}
          onMap={setMapB}
        />
      )}
      {map && options.labels && (
        <DeptLabels
          map={map}
          pkg={pkg}
          mode={mode}
          product={visibleProduct ?? product}
          date={date}
          outlook={outlook}
          region={region}
          corridorIds={corridorIds}
          hovered={hover?.dept ?? null}
          onSelect={props.onSelectRegion}
        />
      )}
      {hover && map && (
        <MapTooltip
          pkg={pkg}
          mode={mode}
          product={mode === 'compare' ? (hover.side === 'right' ? 'spa03' : 'spc03') : product}
          date={date}
          outlook={outlook}
          hover={hover}
          width={map.getContainer().clientWidth}
          height={map.getContainer().clientHeight}
        />
      )}
      {cellId !== null && mode === 'spi' && (
        <PinnedCell pkg={pkg} product={product} date={date} cellId={cellId} onClose={() => props.onSelectCell(null)} />
      )}
      <MapTools
        options={options}
        onOptions={props.onOptions}
        onZoomIn={() => zoomBy(1)}
        onZoomOut={() => zoomBy(-1)}
        onReset={() => flyTo('HN')}
      />
    </div>
  );
}
