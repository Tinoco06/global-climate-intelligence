import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { LoadedPackage } from '../types';
import type { Theme } from '../prefs';
import { rampLUT, rampStops, SPI_DOMAIN } from '../domain/spiRamp';
import { HONDURAS_BOUNDS, MAP_MAX_BOUNDS } from '../domain/scope';
import { easeInOutCubic, MOTION } from '../motion';
import { targetBounds, targetPoints, toLngLatBounds } from './camera';
import { fieldStore, type FieldData } from './fields';
import { ClimateLayer, type ClimateColors } from './gl/ClimateLayer';
import { OutlineLayer, type OutlineColors } from './gl/OutlineLayer';
import { countryRings, exteriorRings, type RectLike } from './geometry';
import { cellAt, cellOutline } from './gl/grid';
import { triangulate } from './gl/mesh';
import { mapAtRest, openingCenter, openingRadius } from './opening';
import type { TransitionTiming } from './gl/transition';
import { GroundPrint } from './GroundPrint';
import type { HoverStore } from './hover';
import { addClimate, addGeography, applyPalette, baseStyle, CLIMATE_LAYER, FIRST_LINE_LAYER, markCell, OUTLINES_LAYER } from './layers';
import type { MapOptions } from './options';
import { MAP_PALETTES, type MapPalette } from './palette';
import { fieldOn, panesFor } from './panes';
import { pixelRatio, type Quality, type QualityLevel } from './quality';
import { QualityWatch } from './QualityWatch';
import { regionFinder, type RegionFinder } from './regions';
import { loadContours } from './contours';
import { serveDem, type DemTiles } from './demTiles';
import type { TerrainIndex } from './terrain';
import { TerrainView, type Tilt } from './TerrainView';
import { tileZoom } from './tileZoom';
import { fitTilted, lngLat } from './tiltedFit';
import type { MapView, Side } from './types';

// Bundle the worker with the app so it is served from our own origin (dev and build).
maplibregl.setWorkerUrl(workerUrl);

/** Where the opening flight starts: Central America around Honduras. */
const OPENING_BOUNDS = [-91.6, 11.2, -80.9, 18.6] as const;
/** The opening camera leans over the region, then lands on Honduras at the view's own angles (3D lean, or flat). */
const OPENING_TILT = { pitch: 58, bearing: -18 } as const;
/**
 * How far the camera may go: the drawn region plus a margin. MapLibre keeps the whole screen inside this box as if the
 * camera looked straight down; a camera leaning in over Honduras stands well south of the country, and a tall phone
 * screen covers many degrees of latitude, so the box must reach past the drawn region or MapLibre pushes the view off.
 */
const CAMERA_BOUNDS: [number, number, number, number] = [MAP_MAX_BOUNDS[0] - 4, MAP_MAX_BOUNDS[1] - 6, MAP_MAX_BOUNDS[2] + 4, MAP_MAX_BOUNDS[3] + 4];
/** Closest the camera goes when it frames a department, and by hand. */
const FRAME_MAX_ZOOM = 8.6;
const MAX_ZOOM = 11;
/** How far out the reader can go beyond the framing of the whole country. */
const ZOOM_OUT_MARGIN = 0.9;
const NO_MOTION: TransitionTiming = { fade: 0, out: 0, in: 0 };

/** A position inside Honduras: its department and, where one was published, the native cell. */
export interface Hit {
  dept: string;
  cell: number | null;
  side: Side;
}

export interface EngineOptions {
  container: HTMLElement;
  pkg: LoadedPackage;
  theme: Theme;
  view: MapView;
  options: MapOptions;
  divider: number;
  quality: Quality;
  reduced: boolean;
  label: string;
  /** camera padding that keeps the subject clear of the chrome, read at each move */
  padding: () => maplibregl.PaddingOptions;
  hover: HoverStore;
  onPick: (hit: Hit) => void;
  /** the map has its layers: from now on it can be told what to show */
  onLoaded: () => void;
  /** the map has everything it shows, or has waited long enough, and starts to move; where motion is reduced it stands still */
  onReady: () => void;
  onQuality: (level: QualityLevel) => void;
  onFail: (e: Error) => void;
}

const climateColors = (p: MapPalette): ClimateColors => ({
  land: p.land,
  noData: p.noData,
  noDataLine: p.noDataLine,
  cellLine: p.cellLine,
  hoverCell: p.hoverCell,
  hoverCellRing: p.hoverCellRing,
  mask: p.mask,
});

const outlineColors = ({ hover, selected, selectedHalo }: MapPalette): OutlineColors => ({ hover, selected, selectedHalo });

/**
 * The map itself, apart from React: one MapLibre map, the climate layer inside it, the camera, picking and the opening
 * sequence. React tells it what to show; it answers with what the pointer is over and what was picked.
 */
export class MapEngine {
  readonly map: maplibregl.Map;
  private readonly climate: ClimateLayer;
  private readonly outlines: OutlineLayer;
  private readonly print: GroundPrint;
  /** published data of each source, as the map draws it */
  field: (id: string) => FieldData | null;
  private readonly regionAt: RegionFinder;
  /** the package the map draws: the year shown changes it, the geometry stays */
  private pkg: LoadedPackage;
  /** the map has its layers */
  private loaded = false;
  private view: MapView;
  private options: MapOptions;
  private palette: MapPalette;
  private terrainIndex: TerrainIndex | null = null;
  private terrain: TerrainView | null = null;
  private dem: DemTiles | null = null;
  private quality: Quality;
  private readonly watch: QualityWatch;
  private reduced: boolean;
  private divider: number;
  private corridor: readonly string[] | null = null;
  private framed: string | null = 'HN';
  /** the opening: first the map gets everything ready, unseen; then its flight, the department lines, the data and the bloom */
  private opening: 'preparing' | 'playing' | null = null;
  private openingStart = 0;
  /** settles once it is known whether there is elevation, and all that is made from it is there */
  private readonly terrainReady: Promise<void>;
  private terrainDone: () => void = () => undefined;
  private opened = false;
  private dateFade: number = MOTION.layerFade;
  private pointer: maplibregl.MapMouseEvent | null = null;
  private pointerFrame = 0;
  private readonly timers: number[] = [];
  private disposed = false;

  constructor(private readonly o: EngineOptions) {
    const { pkg } = o;
    this.pkg = pkg;
    this.view = o.view;
    this.options = o.options;
    this.palette = MAP_PALETTES[o.theme];
    this.quality = o.quality;
    this.reduced = o.reduced;
    this.divider = o.divider;
    this.terrainReady = new Promise((resolve) => {
      this.terrainDone = resolve;
    });
    this.field = fieldStore(pkg);
    this.regionAt = regionFinder(pkg.boundaries);
    const shapes = (level: string) => pkg.boundaries.features.filter((f) => f.properties.level === level);
    this.climate = new ClimateLayer({
      id: CLIMATE_LAYER,
      country: triangulate(shapes('country').map((f) => f.geometry)),
      departments: new Map(shapes('department').map((f) => [f.properties.id, triangulate([f.geometry])])),
      field: this.field,
      ramp: { lut: rampLUT(rampStops(pkg.catalog.legend)), domain: SPI_DOMAIN },
      colors: climateColors(this.palette),
      onError: o.onFail,
    });
    this.outlines = new OutlineLayer({
      id: OUTLINES_LAYER,
      rings: new Map(shapes('department').map((f) => [f.properties.id, exteriorRings(f.geometry)])),
      colors: outlineColors(this.palette),
    });
    this.map = new maplibregl.Map(this.mapOptions());
    this.map.touchZoomRotate.disableRotation();
    this.map.keyboard.disableRotation();
    this.print = new GroundPrint(this.map);
    this.watch = new QualityWatch(
      () => this.map.isMoving(),
      () => this.quality,
      (next) => this.setQuality(next),
    );
    this.setLabel(o.label);
    this.listen();
  }

  private mapOptions(): maplibregl.MapOptions {
    const { container, quality, reduced } = this.o;
    return {
      container,
      style: baseStyle(this.palette, reduced ? 0 : MOTION.theme),
      ...this.startCamera(reduced),
      // MapLibre's own gesture motion (drag inertia, keyboard steps, double-click zoom) follows the app, not the system
      reduceMotion: reduced,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      maxBounds: CAMERA_BOUNDS,
      maxZoom: MAX_ZOOM,
      pixelRatio: this.canvasRatio(),
      canvasContextAttributes: { antialias: quality.antialias, powerPreference: 'high-performance' },
    };
  }

  private listen(): void {
    this.map.on('load', this.onLoad);
    this.map.on('click', this.onClick);
    this.map.on('mousemove', this.onPointer);
    this.map.on('mouseout', this.onLeave);
    this.map.on('dragstart', this.onLeave);
    this.map.on('movestart', this.onMoveStart);
    this.map.on('moveend', this.onMoveEnd);
    this.map.on('resize', this.onResize);
    this.map.on('terrain', this.onTerrain);
    this.map.on('sourcedata', this.onSource);
    this.map.on('webglcontextlost', this.onContextLost);
  }

  dispose(): void {
    this.disposed = true;
    this.watch.end();
    cancelAnimationFrame(this.pointerFrame);
    for (const t of this.timers) window.clearTimeout(t);
    this.o.hover.set(null);
    this.terrain?.dispose();
    this.climate.onRemove(this.map); // the map goes without a word to its layers, and this one has a clock of its own
    this.map.remove();
    this.dem?.close();
  }

  // ---- what to show

  setView(view: MapView): void {
    this.view = view;
    if (this.opened) this.showData(this.timing());
    this.apply3d();
    this.readPointer();
  }

  /**
   * Another year of the same grid and boundaries: the map reads the new data from now on. The caller sets the view
   * of the new year next (a date of the old year has no layer in the new data).
   */
  setPackage(pkg: LoadedPackage): void {
    if (pkg === this.pkg) return;
    this.pkg = pkg;
    this.field = fieldStore(pkg);
    this.climate.setFieldSource(this.field);
  }

  /** Length of the crossfade between two dates; playback shortens it. */
  setDateFade(ms: number): void {
    this.dateFade = ms;
  }

  setDivider(x: number): void {
    this.divider = x;
    if (this.view.mode === 'compare') this.climate.setDivider(x);
  }

  setOptions(options: MapOptions): void {
    this.options = options;
    this.terrain?.setRelief(this.reliefShown());
    this.apply3d();
    this.climate.setOpacity(options.opacity, this.ms(MOTION.opacity));
    this.climate.setSmooth(options.render === 'smooth', this.ms(MOTION.viewChange));
    this.climate.setBicubic(options.interp === 'bicubic');
    if (this.map.getLayer('graticule')) this.map.setLayoutProperty('graticule', 'visibility', options.graticule ? 'visible' : 'none');
  }

  setTheme(theme: Theme): void {
    if (MAP_PALETTES[theme] === this.palette) return;
    this.palette = MAP_PALETTES[theme];
    this.climate.setColors(climateColors(this.palette), this.ms(MOTION.theme));
    this.outlines.setColors(outlineColors(this.palette), this.ms(MOTION.theme));
    this.terrain?.setPalette(this.palette);
    applyPalette(this.map, this.palette);
    this.print.follow('whole');
  }

  setReduced(reduced: boolean): void {
    this.reduced = reduced;
    // stillness asked for while the opening plays: it ends at once, where it would have ended
    if (reduced && this.opening) this.endOpening();
  }

  setLabel(label: string): void {
    this.map.getCanvas().setAttribute('aria-label', label);
  }

  /** Outline the chosen departments and veil the rest by `veil` (0–1). */
  select(ids: readonly string[], veil: number): void {
    this.climate.setFocus(ids.length ? ids : null, veil, this.ms(MOTION.focus));
    this.outlines.select(ids, this.ms(MOTION.trace));
  }

  setCorridor(ids: readonly string[] | null): void {
    this.corridor = ids;
  }

  /** Elevation for the relief shading and the 3D view; null leaves the map flat. */
  setTerrain(index: TerrainIndex | null): void {
    this.terrainIndex = index;
    void this.mountTerrain().finally(this.terrainDone);
  }

  /** Settles once everything made from the elevation is in the map. */
  private async mountTerrain(): Promise<void> {
    const index = this.terrainIndex;
    if (!index || this.terrain || !this.loaded) return;
    // the 3D view raises Honduras as a scale model of the country
    const block = countryRings(this.pkg.boundaries.features);
    this.dem = serveDem({ index, rings: block });
    const terrain = new TerrainView(this.map, index, this.palette, {
      block: block.length ? block : null,
      surface: this.climate.surface,
    });
    this.terrain = terrain;
    terrain.setDetail(this.quality.fineGround);
    terrain.setRelief(this.reliefShown());
    this.apply3d();
    const lines = index.contours && loadContours(index.contours).then((data) => {
      if (data && !this.disposed) terrain.setContours(data);
    });
    await Promise.all([terrain.built, lines]);
  }

  /**
   * The 3D view needs the terrain, one map (the side-by-side comparison stays flat, so that both sides are read at the
   * same scale) and a device that keeps up. Switching it moves the camera to the new angles; during the opening the
   * flight simply lands with them.
   */
  private apply3d(): void {
    const on = this.options.view3d && this.view.mode !== 'compare' && this.quality.level !== 'low';
    const unseen = this.opening === 'preparing';
    if (!this.terrain?.set3d(on, unseen)) return;
    if (unseen) return; // the flight has yet to start: it lands with the new angles
    // the flight keeps its landing time, and never turns into a jump when little of it is left
    const landing = this.opening && Math.max(MOTION.zoom, MOTION.intro - (performance.now() - this.openingStart));
    const duration = landing ?? this.ms(MOTION.tilt);
    // a framed place is framed again at the new angles: seen leaning in, it would otherwise shrink
    if (this.framed !== null) this.frame(this.framed, duration, this.terrain.tilt(this.framed !== 'HN'), landing ? 'fly' : 'ease');
    else this.map.easeTo({ ...this.terrain.tilt(), duration, easing: easeInOutCubic, essential: true });
  }

  /** Mark a pinned cell of the drought indicator with its exact footprint. */
  pin(cell: number | null): void {
    const field = cell === null ? null : this.field(fieldOn(this.view, 'left'));
    markCell(this.map, field && cell !== null ? cellOutline(field.grid, cell) : null);
  }

  // ---- camera

  /** Fly to a target. In 3D the camera leans further over a department and keeps the reader's turn of the map. */
  fly(target: string): void {
    if (this.opening === 'preparing') {
      this.framed = target; // the opening flies there
      return;
    }
    const tilt = this.terrain?.is3d ? { pitch: this.terrain.tilt(target !== 'HN').pitch, bearing: this.map.getBearing() } : undefined;
    this.frame(target, this.ms(MOTION.fly), tilt);
  }

  /** The whole country again, north up (or the opening angle of the 3D view). */
  reset(): void {
    if (this.opening === 'preparing') this.framed = 'HN';
    else this.frame('HN', this.ms(MOTION.fly), this.restingTilt());
  }

  /** What the map holds at a position, as a click there would pick it; null outside Honduras. */
  locate(lon: number, lat: number): Hit | null {
    const hit = this.hitAt(new maplibregl.LngLat(lon, lat), this.map.project([lon, lat]).x);
    return hit && { dept: hit.dept, cell: hit.cell, side: hit.side };
  }

  /** Whether a position is inside Honduras (on its land, where the data is drawn). */
  isInside(lon: number, lat: number): boolean {
    return this.regionAt(lon, lat) !== null;
  }

  /** The part of the map no panel covers, in map pixels: where a tooltip may stand. */
  clearArea(): RectLike {
    const { top = 0, bottom = 0, left = 0, right = 0 } = this.o.padding();
    const c = this.map.getContainer();
    return { left, top, right: c.clientWidth - right, bottom: c.clientHeight - bottom };
  }

  zoomBy(delta: number): void {
    this.map.easeTo({ zoom: this.map.getZoom() + delta, duration: this.ms(MOTION.zoom), essential: true });
  }

  /**
   * Frame a target; the camera keeps its angles unless `tilt` gives new ones. It flies (out, across and in) or, for a
   * change of angle over the same place, eases straight there.
   */
  private frame(target: string, duration: number, tilt?: Tilt, path: 'fly' | 'ease' = 'fly'): void {
    const angles = tilt ?? { pitch: this.map.getPitch(), bearing: this.map.getBearing() };
    // "essential": the app's motion applies (this.ms gives 0 where it must be still), not the system setting
    const motion = { duration, easing: easeInOutCubic, essential: true };
    const tilted = angles.pitch > 1 ? this.tiltedCamera(target, angles) : null;
    if (tilted && path === 'ease') this.map.easeTo({ ...tilted, ...motion });
    else if (tilted) this.map.flyTo({ ...tilted, ...motion });
    else {
      const bounds = toLngLatBounds(targetBounds(this.pkg.boundaries, target, this.corridor));
      this.map.fitBounds(bounds, { padding: this.o.padding(), ...angles, maxZoom: FRAME_MAX_ZOOM, linear: path === 'ease', ...motion });
    }
    this.framed = target;
  }

  /** The camera that frames a target as the leaning camera sees it: MapLibre's fitBounds frames it as seen from above. */
  private tiltedCamera(target: string, tilt: Tilt): maplibregl.CameraOptions | null {
    const { clientWidth: width, clientHeight: height } = this.map.getContainer();
    const { top = 0, bottom = 0, left = 0, right = 0 } = this.o.padding();
    const view = { width, height, padding: { top, bottom, left, right }, fov: this.map.getVerticalFieldOfView() };
    const cam = fitTilted(targetPoints(this.pkg.boundaries, target, this.corridor), tilt, view, FRAME_MAX_ZOOM);
    return cam && { center: lngLat(cam.center), zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing };
  }

  /** The camera's angles at rest over the whole country: the 3D view's lean, or straight down. */
  private restingTilt(): Tilt {
    return this.terrain?.tilt() ?? { pitch: 0, bearing: 0 };
  }

  /** The opening starts over Central America, leaning; with motion reduced the map opens on Honduras, flat. */
  private startCamera(reduced: boolean): Pick<maplibregl.MapOptions, 'bounds' | 'fitBoundsOptions' | 'pitch' | 'bearing'> {
    return reduced
      ? { bounds: HONDURAS_BOUNDS, fitBoundsOptions: { padding: this.o.padding() } }
      : { bounds: [...OPENING_BOUNDS], ...OPENING_TILT };
  }

  /** Let the reader go a little further out than the whole country, on any screen shape. */
  private limitZoom(): void {
    const fit = this.map.cameraForBounds(HONDURAS_BOUNDS, { padding: this.o.padding() })?.zoom;
    if (typeof fit === 'number' && Number.isFinite(fit)) this.map.setMinZoom(Math.max(2, fit - ZOOM_OUT_MARGIN));
  }

  // ---- opening

  private readonly onLoad = (): void => {
    addGeography(this.map, this.pkg, this.palette, this.climate, this.outlines);
    this.loaded = true;
    if (!this.reduced) this.opening = 'preparing';
    this.o.onLoaded();
    this.limitZoom();
    if (this.reduced) {
      this.opened = true;
      this.showData(NO_MOTION);
      this.o.onReady();
      return;
    }
    this.map.setPaintProperty(FIRST_LINE_LAYER, 'line-opacity-transition', { duration: 0 });
    this.map.setPaintProperty(FIRST_LINE_LAYER, 'line-opacity', 0);
    this.watch.watch();
    void mapAtRest(this.map, [this.terrainReady], MOTION.prepare).then(() => {
      if (this.disposed || this.opening !== 'preparing') return;
      if (!document.hidden) this.watch.preview(this.drawNow);
      this.open();
    });
  };

  /** Once per visit: the ground, then the departments, then the data, while the camera lands on Honduras. */
  private open(): void {
    this.opening = 'playing';
    this.openingStart = performance.now();
    this.o.onReady();
    this.land(this.framed ?? 'HN', MOTION.intro);
    this.after(MOTION.introLines, () => this.showLines(MOTION.reveal));
    this.after(MOTION.introData, () => {
      this.opened = true;
      this.showData({ ...this.timing(), in: MOTION.reveal });
      this.climate.bloom(openingCenter(), openingRadius(), MOTION.bloom);
    });
    this.after(Math.max(MOTION.intro, MOTION.introData + MOTION.bloom), () => {
      this.opening = null;
    });
  }

  /** Where the opening takes the camera: Honduras, or the place picked while the map was being prepared. */
  private land(target: string, duration: number): void {
    this.frame(target, duration, this.terrain?.tilt(target !== 'HN') ?? this.restingTilt());
  }

  /** The opening, all at once: what it would have shown when it ended. */
  private endOpening(): void {
    const unseen = this.opening === 'preparing';
    this.opening = null;
    for (const t of this.timers.splice(0)) window.clearTimeout(t);
    this.showLines(0);
    this.climate.endBloom();
    if (!this.opened) {
      this.opened = true;
      this.showData(NO_MOTION);
    }
    // the camera lands where the flight was going, unless the reader has already taken it elsewhere
    if (unseen || this.framed === 'HN') this.land(this.framed ?? 'HN', 0);
    if (unseen) this.o.onReady();
  }

  private showLines(ms: number): void {
    this.map.setPaintProperty(FIRST_LINE_LAYER, 'line-opacity-transition', { duration: ms });
    this.map.setPaintProperty(FIRST_LINE_LAYER, 'line-opacity', 1);
    this.print.follow('in turns');
  }

  private after(ms: number, run: () => void): void {
    this.timers.push(window.setTimeout(run, ms));
  }

  private showData(timing: TransitionTiming): void {
    const { left, right } = panesFor(this.pkg, this.view);
    const compare = this.view.mode === 'compare';
    this.climate.setDivider(compare ? this.divider : null);
    this.climate.show('left', left, timing);
    this.climate.show('right', right, compare ? timing : NO_MOTION);
  }

  private timing(): TransitionTiming {
    return this.reduced ? NO_MOTION : { fade: this.dateFade, out: MOTION.sourceOut, in: MOTION.sourceIn };
  }

  private ms(duration: number): number {
    return this.reduced ? 0 : duration;
  }

  // ---- pointer

  private hitAt(at: maplibregl.LngLat, x: number): (Hit & { field: string }) | null {
    const dept = this.regionAt(at.lng, at.lat);
    if (dept === null) return null; // outside Honduras there is nothing to read
    const compare = this.view.mode === 'compare';
    const side: Side = compare && x > this.divider * this.map.getCanvas().clientWidth ? 'right' : 'left';
    const field = fieldOn(this.view, side);
    const grid = this.field(field)?.grid;
    return { dept, side, field, cell: grid ? cellAt(grid, at.lng, at.lat) : null };
  }

  private readonly onClick = (e: maplibregl.MapMouseEvent): void => {
    if (!this.loaded) return; // nothing to pick before the layers exist
    const hit = this.hitAt(e.lngLat, e.point.x);
    if (hit) this.o.onPick({ dept: hit.dept, cell: hit.cell, side: hit.side });
  };

  private readonly onPointer = (e: maplibregl.MapMouseEvent): void => {
    this.pointer = e;
    if (!this.pointerFrame) this.pointerFrame = requestAnimationFrame(this.readPointer);
  };

  /** What lies under the pointer, read again from its place on screen: the camera may have moved since the event. */
  private readonly readPointer = (): void => {
    this.pointerFrame = 0;
    const e = this.pointer;
    if (!e || !this.loaded || this.map.isMoving()) return;
    const hit = this.hitAt(this.map.unproject(e.point), e.point.x);
    this.map.getCanvas().style.cursor = hit ? 'pointer' : '';
    this.highlight(hit?.dept ?? null);
    this.climate.setHover(hit && hit.cell !== null ? { pane: hit.side, field: hit.field, cell: hit.cell } : null);
    this.o.hover.set(hit && { dept: hit.dept, cell: hit.cell, side: hit.side }, { x: e.point.x, y: e.point.y });
  };

  private readonly onLeave = (): void => {
    this.pointer = null;
    this.clearHover();
  };

  private clearHover(): void {
    this.map.getCanvas().style.cursor = '';
    this.highlight(null);
    this.climate.setHover(null);
    this.o.hover.set(null);
  }

  /** Light up one department's outline. */
  highlight(dept: string | null): void {
    this.outlines.setHover(dept);
  }

  // ---- device

  private canvasRatio(): number {
    return pixelRatio(this.quality, window.devicePixelRatio || 1);
  }

  /** Give the canvas the pixels its quality asks for; not more of them while a ground on its way down is still up. */
  private readonly fitCanvas = (): void => {
    if (this.disposed) return;
    const [now, next] = [this.map.getPixelRatio(), this.canvasRatio()];
    if (next === now || (next > now && this.quality.level === 'low' && this.map.getTerrain())) return;
    this.map.setPixelRatio(next);
    this.map.redraw(); // a new size clears the canvas
  };

  /** The map tells of its terrain while that is still being changed: the canvas waits until all of it is done. */
  private readonly onTerrain = (): void => queueMicrotask(this.fitCanvas);

  /** A source is about to load its first tiles. */
  private readonly onSource = ({ sourceId, sourceDataType }: maplibregl.MapSourceDataEvent): void => {
    const source = sourceDataType === 'metadata' && this.map.getSource(sourceId);
    if (source) source.calculateTileZoom = tileZoom;
  };

  private readonly onResize = (): void => {
    if (!this.loaded) return;
    this.limitZoom();
    if (this.map.getPixelRatio() !== this.canvasRatio()) this.fitCanvas();
    else if (this.framed !== null && this.opened && !this.map.isMoving()) this.frame(this.framed, 0);
  };

  private readonly onMoveStart = (e: { originalEvent?: unknown }): void => {
    // Moved by hand: a later change of window size must not take the reader back to the last framing.
    if (e.originalEvent) this.framed = null;
    // the ground under the pointer is about to change: no tooltip may describe a place it has left
    this.clearHover();
    this.watch.watch();
  };

  private readonly onMoveEnd = (): void => {
    if (this.pointer && !this.pointerFrame) this.pointerFrame = requestAnimationFrame(this.readPointer);
  };

  /** Draw the map and wait until the graphics card is done with it: reading a pixel back takes that long. */
  private readonly drawNow = (): void => {
    this.map.redraw();
    const gl = this.map.getCanvas().getContext('webgl2');
    gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  };

  private setQuality(quality: Quality): void {
    this.quality = quality;
    this.terrain?.setDetail(quality.fineGround);
    this.terrain?.setRelief(this.reliefShown());
    this.apply3d();
    this.fitCanvas();
    this.o.onQuality(quality.level);
  }

  /** The shading is a backdrop, not data: on a device that cannot keep up it waits, whatever the reader chose. */
  private reliefShown(): boolean {
    return this.options.relief && this.quality.level !== 'low';
  }

  /** MapLibre rebuilds its own layers after the browser takes the graphics context away, but not custom ones. */
  private readonly onContextLost = (): void => {
    // the map says the same when only its workers restarted: what the context holds is then still good
    if (this.map.getCanvas().getContext('webgl2')?.isContextLost()) this.terrain?.release();
    this.map.once('style.load', () => {
      if (!this.map.getLayer(CLIMATE_LAYER)) addClimate(this.map, this.climate);
      if (!this.map.getLayer(OUTLINES_LAYER)) this.map.addLayer(this.outlines);
      this.terrain?.restore();
    });
  };
}
