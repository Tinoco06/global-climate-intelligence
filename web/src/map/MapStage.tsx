import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { LoadedPackage, ProductId } from '../types';
import type { Theme } from '../prefs';
import { useReducedMotion } from '../hooks/useMediaQuery';
import { useT } from '../i18n';
import { avoidRects, measurePadding } from './camera';
import { CompareSwipe } from './CompareSwipe';
import { probeDevice } from './device';
import type { HoverStore } from './hover';
import { MapEngine, type Hit } from './MapEngine';
import { MapFallback } from './MapFallback';
import { MapLabels } from './MapLabels';
import { MapTools } from './MapTools';
import { MapTooltip } from './MapTooltip';
import type { MapOptions } from './options';
import { PinnedCell } from './PinnedCell';
import type { QualityLevel } from './quality';
import { loadTerrainIndex, type TerrainIndex } from './terrain';
import type { CameraRequest, MapMode, MapView, OutlookChoice } from './types';

export type { CameraRequest, MapMode, OutlookChoice } from './types';
export type { MapOptions } from './options';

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
  /** length of the crossfade between two dates, ms */
  dateFade: number;
  hover: HoverStore;
  /** element holding the floating chrome, marked with data-obstruct="top|bottom|left|right" */
  chromeRoot: RefObject<HTMLElement | null>;
  /** the map has everything it shows, or has waited long enough, and its opening starts; or it cannot run here and the fallback is shown */
  onReady: () => void;
}

/** How strongly the departments out of focus are veiled. Their data stays readable under it. */
const VEIL = { department: 0.42, corridor: 0.62 } as const;

/**
 * The map and what floats right over it. Drawing lives in MapEngine; this component hands it the state of the
 * workspace, one effect per concern, and draws the interface elements that follow the map.
 */
export function MapStage(props: Props) {
  const t = useT();
  const reduced = useReducedMotion();
  const container = useRef<HTMLDivElement | null>(null);
  const [engine, setEngine] = useState<MapEngine | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // undefined until it is known whether this copy of GCI has elevation
  const [dem, setDem] = useState<TerrainIndex | null | undefined>(undefined);
  const terrain = dem ?? null;
  const [quality, setQuality] = useState<QualityLevel | null>(null);
  const { pkg, theme, mode, product, date, region, corridorIds, cellId, options, camera, divider, dateFade, hover } = props;
  const { source, variable, target } = props.outlook;
  const view = useMemo<MapView>(() => ({ mode, product, date, outlook: { source, variable, target } }), [mode, product, date, source, variable, target]);
  const veil = corridorIds ? VEIL.corridor : VEIL.department;
  const latest = useRef({ ...props, view, reduced, label: t.map.aria });
  latest.current = { ...props, view, reduced, label: t.map.aria };

  /** A click on the map and a searched position pick the same things. */
  const pick = (hit: Hit) => {
    latest.current.onSelectRegion(hit.dept);
    // a pinned cell belongs to one source: only in the single-source view
    if (latest.current.mode === 'spi') latest.current.onSelectCell(hit.cell);
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;

  // ---- elevation is optional and loads once, apart from the climate data
  useEffect(() => {
    let live = true;
    void loadTerrainIndex().then((index) => {
      if (live) setDem(index);
    });
    return () => {
      live = false;
    };
  }, []);

  // ---- one engine per set of boundaries and grids (the same in every year); everything else reaches it through the
  // effects below, and a change of year through setPackage
  useEffect(() => {
    const el = container.current;
    const quality = el && probeDevice();
    if (!el || !quality) {
      setFailed(true);
      return;
    }
    const p = latest.current;
    let made: MapEngine | null = null;
    const fail = () => {
      setFailed(true);
      setEngine(null);
    };
    const start = () => {
      setReady(true);
      latest.current.onReady();
    };
    try {
      made = new MapEngine({
        container: el,
        pkg,
        theme: p.theme,
        view: p.view,
        options: p.options,
        divider: p.divider,
        quality,
        reduced: p.reduced,
        label: p.label,
        // the chrome, and the map tools that float over the map itself
        padding: () => measurePadding(el, [latest.current.chromeRoot.current, el.parentElement]),
        hover: p.hover,
        onPick: (hit) => pickRef.current(hit),
        onLoaded: () => setEngine(made),
        onReady: start,
        onQuality: (level) => {
          document.documentElement.dataset.quality = level;
          setQuality(level);
        },
        onFail: fail,
      });
      document.documentElement.dataset.quality = quality.level;
      setQuality(quality.level);
    } catch {
      fail();
    }
    return () => {
      setEngine(null);
      setReady(false);
      made?.dispose();
    };
    // the year changes `pkg` (its values and statistics), not these: the engine stays and is handed the new data
  }, [pkg.boundaries, pkg.cells]);

  // the package goes in before the view, so that the new date is looked up in the new year's data
  useEffect(() => engine?.setPackage(pkg), [engine, pkg]);

  useEffect(() => engine?.setReduced(reduced), [engine, reduced]);
  useEffect(() => engine?.setLabel(t.map.aria), [engine, t]);
  useEffect(() => engine?.setTheme(theme), [engine, theme]);
  useEffect(() => engine?.setOptions(options), [engine, options]);
  useEffect(() => engine?.setDateFade(dateFade), [engine, dateFade]);
  useEffect(() => engine?.setDivider(divider), [engine, divider]);
  useEffect(() => engine?.setView(view), [engine, view, pkg]);
  useEffect(() => {
    if (dem !== undefined) engine?.setTerrain(dem);
  }, [engine, dem]);
  useEffect(() => {
    if (!engine) return;
    engine.setCorridor(corridorIds);
    engine.select(corridorIds ?? (region === 'HN' ? [] : [region]), veil);
  }, [engine, region, corridorIds, veil]);
  useEffect(() => engine?.pin(mode === 'spi' ? cellId : null), [engine, cellId, mode, product]);
  useEffect(() => {
    if (camera.n > 0) engine?.fly(camera.target);
  }, [engine, camera]);

  useEffect(() => {
    if (failed) latest.current.onReady();
  }, [failed]);

  if (failed) {
    return <MapFallback pkg={pkg} view={view} region={region} onSelectRegion={props.onSelectRegion} />;
  }
  return (
    <div className="mapstage" data-map={ready ? 'ready' : 'loading'}>
      <div ref={container} className="mapstage-canvas" inert={!ready} />
      <p className="sr-only">{t.map.keyboardHint}</p>
      {mode === 'compare' && engine && (
        <CompareSwipe pkg={pkg} divider={divider} onDivider={props.onDivider} room={() => engine.clearArea()} chromeRoot={props.chromeRoot} />
      )}
      {engine && options.labels && (
        <MapLabels
          engine={engine}
          pkg={pkg}
          view={view}
          options={options}
          theme={theme}
          region={region}
          corridorIds={corridorIds}
          veil={veil}
          divider={divider}
          hover={hover}
          shown={ready}
          onSelect={props.onSelectRegion}
        />
      )}
      {engine && (
        <MapTooltip
          pkg={pkg}
          view={view}
          options={options}
          hover={hover}
          room={() => ({ clear: engine.clearArea(), avoid: avoidRects(engine.map.getContainer(), [props.chromeRoot.current, engine.map.getContainer().parentElement]) })}
        />
      )}
      {cellId !== null && mode === 'spi' && (
        <PinnedCell pkg={pkg} product={product} date={date} cellId={cellId} onClose={() => props.onSelectCell(null)} />
      )}
      <MapTools
        regions={pkg.catalog.regions}
        region={region}
        options={options}
        onOptions={props.onOptions}
        terrain={terrain?.info ?? null}
        reliefPaused={quality === 'low'}
        can3d={terrain !== null && mode !== 'compare' && quality !== 'low'}
        onRegion={props.onSelectRegion}
        onCoordinates={(at) => {
          const hit = engine?.locate(at.lon, at.lat);
          if (hit) pick(hit);
          return Boolean(hit);
        }}
        onZoom={(delta) => engine?.zoomBy(delta)}
        onReset={() => engine?.reset()}
      />
    </div>
  );
}
