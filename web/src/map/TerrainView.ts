import type * as maplibregl from 'maplibre-gl';
import type { ContourData } from './contours';
import { BLOCK_SCHEME, groundSampler, PLINTH, ringsBox } from './blockDem';
import type { Ring } from './geometry';
import { BlockWalls, type WallColors } from './gl/BlockWalls';
import { BLOCK_RELIEF_LAYER, BLOCK_WALLS_LAYER, CONTOUR_LAYERS, contextReliefAnchor, FIRST_LINE_LAYER, GROUND_LAYER, RELIEF_CONTEXT_LAYER, RELIEF_LAYER } from './layers';
import type { MapPalette } from './palette';
import { DEM_SCHEME, EXAGGERATION, type TerrainIndex } from './terrain';

/**
 * The shading and the 3D ground each need their own source: they ask for tiles at different zooms. The relief shading
 * reads the true elevation; the 3D ground and its own shading read the scale model (blockDem.ts).
 */
const SHADE_SOURCE = 'dem-shade';
const GROUND_SOURCE = 'dem-ground';
const BLOCK_SHADE_SOURCE = 'dem-block-shade';
/**
 * Cells per tile side of the 3D ground's mesh on a capable device, against MapLibre's 128: the model's sides drop
 * within half the distance. The mesh is indexed with 16 bits, so a tile holds at most 65 535 vertices, skirts included.
 */
const FINE_MESH = 240;
/** How the 3D view looks at the whole country: leaning in, turned a little so that the ranges show their slopes. */
const TILT = { pitch: 55, bearing: -17 } as const;
/** Over one department the camera leans further, down towards its valleys. */
const CLOSE_PITCH = 60;
const FLAT = { pitch: 0, bearing: 0 } as const;
/** Light from the north-west, the usual direction in cartography. */
const SUN = 315;
/**
 * The shading spreads each elevation tile over twice its size on screen: a quarter of the tiles to load and light, and
 * softer shading, which suits a backdrop under the data. The 3D ground keeps the full detail.
 */
const SHADE_STRETCH = 2;
/**
 * Around Honduras the ground is lit by three lights from the north-west quarter (multidirectional shading, as in GDAL),
 * which brings out the ridges. Over Honduras the shading stays single and neutral, so that it never shifts a data colour.
 */
const CONTEXT_LIGHTS = [270, 315, 360] as const;
const CONTEXT_ALTITUDES = [35, 40, 35] as const;
/**
 * Zooms over which the contour lines fade out. They are traced from zoom 8 elevation and simplified by 1.5 of its
 * pixels, about 900 m: past zoom 10 that error spans several screen pixels, against a ground drawn from zoom 10 tiles.
 */
const CONTOUR_FADE = [9.6, 10.4] as const;

type HillshadePaint = NonNullable<maplibregl.HillshadeLayerSpecification['paint']>;

export interface TerrainViewOptions {
  /** a finer 3D ground mesh, for capable devices */
  fineMesh: boolean;
  /** the outline of the country, to raise it as a scale model; null keeps the plain ground */
  block: readonly Ring[] | null;
  /** the data drawn straight onto the raised ground: in the map only while the ground is raised */
  surface: maplibregl.CustomLayerInterface;
}

export interface Tilt {
  pitch: number;
  bearing: number;
}

/** Relief shading and the 3D view. Both come from the elevation package and change nothing in the climate data. */
export class TerrainView {
  private raised = false;
  /** the scale model is up: the 3D ground stays until the camera has come back to looking straight down */
  private grounded = false;
  private relief = false;
  private contours = false;
  private readonly fineMesh: boolean;
  private readonly surface: maplibregl.CustomLayerInterface;
  private readonly walls: BlockWalls | null;

  constructor(
    private readonly map: maplibregl.Map,
    index: TerrainIndex,
    private palette: MapPalette,
    options: TerrainViewOptions,
  ) {
    this.fineMesh = options.fineMesh;
    this.surface = options.surface;
    const ground = options.block ? BLOCK_SCHEME : DEM_SCHEME;
    const sources: (readonly [string, string, number])[] = [
      [SHADE_SOURCE, DEM_SCHEME, SHADE_STRETCH],
      [GROUND_SOURCE, ground, 1],
    ];
    if (options.block) sources.push([BLOCK_SHADE_SOURCE, BLOCK_SCHEME, 1]);
    for (const [id, scheme, stretch] of sources) {
      map.addSource(id, {
        type: 'raster-dem',
        encoding: 'terrarium',
        tiles: [`${scheme}://{z}/{x}/{y}`],
        tileSize: index.tileSize * stretch,
        minzoom: index.minZoom,
        maxzoom: index.maxZoom,
        bounds: index.bounds,
      });
    }
    // the neighbours' ground, under Honduras and its data: only seen around the country
    map.addLayer(
      {
        id: RELIEF_CONTEXT_LAYER,
        type: 'hillshade',
        source: SHADE_SOURCE,
        layout: { visibility: 'none' },
        paint: {
          'hillshade-method': 'multidirectional',
          'hillshade-illumination-direction': [...CONTEXT_LIGHTS],
          'hillshade-illumination-altitude': [...CONTEXT_ALTITUDES],
          'hillshade-illumination-anchor': 'map',
          'hillshade-exaggeration': 0.55,
          ...contextShading(palette),
        },
      },
      contextReliefAnchor(map),
    );
    map.addLayer(
      {
        id: RELIEF_LAYER,
        type: 'hillshade',
        source: SHADE_SOURCE,
        layout: { visibility: 'none' },
        paint: {
          'hillshade-method': 'standard',
          'hillshade-illumination-direction': SUN,
          'hillshade-illumination-anchor': 'map',
          'hillshade-exaggeration': 0.4,
          ...shading(palette),
        },
      },
      FIRST_LINE_LAYER,
    );
    this.walls = options.block ? new BlockWalls(BLOCK_WALLS_LAYER, options.block, wallColors(palette), { exaggeration: EXAGGERATION, plinth: PLINTH }) : null;
    if (!this.walls || !options.block) return;
    const walls = this.walls;
    // the sides stand on the true ground along the border; without it, on the base alone
    groundSampler(index, ringsBox(options.block))
      .then((ground) => walls.setGround(ground))
      .catch(() => walls.setGround(() => 0));
    map.addLayer(
      {
        id: BLOCK_RELIEF_LAYER,
        type: 'hillshade',
        source: BLOCK_SHADE_SOURCE,
        layout: { visibility: 'none' },
        paint: {
          'hillshade-method': 'standard',
          'hillshade-illumination-direction': SUN,
          'hillshade-illumination-anchor': 'map',
          'hillshade-exaggeration': 0.6,
          ...blockShading(palette),
        },
      },
      FIRST_LINE_LAYER,
    );
    map.addLayer(this.walls); // on top: drawn in 3D, after the ground and everything draped on it
  }

  /** Whether the ground is raised: the 3D view. */
  get is3d(): boolean {
    return this.raised;
  }

  /** Camera angles of the current view: the 3D lean (steeper when `close`), or straight down, north up. */
  tilt(close = false): Tilt {
    if (!this.raised) return FLAT;
    return close ? { ...TILT, pitch: CLOSE_PITCH } : TILT;
  }

  setRelief(on: boolean): void {
    this.relief = on;
    this.showLayers();
  }

  /**
   * The flat view shades Honduras from the true elevation; the scale model shades its own ground and sides, so that
   * the sides facing the sun light up. The neighbours keep their printed relief in both views.
   */
  private showLayers(): void {
    const show = (id: string, on: boolean) => this.map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    show(RELIEF_CONTEXT_LAYER, this.relief);
    const model = this.walls !== null && this.grounded;
    show(RELIEF_LAYER, this.relief && !model);
    if (this.walls) {
      show(BLOCK_RELIEF_LAYER, this.relief && model);
      this.walls.setVisible(model);
    }
    this.showContours();
  }

  /**
   * Contour lines drawn from the same elevation: part of the relief, in the 3D view only (the flat scientific view
   * keeps nothing over the data but its outlines). Fainter lines come in as the camera gets closer; all of them leave
   * again near the closest zoom, where lines traced from zoom 8 elevation would cut straight across the finer relief.
   */
  setContours(data: ContourData): void {
    if (this.contours) return;
    this.contours = true;
    this.map.addSource('contours', { type: 'geojson', data: data as never });
    const [minor, major] = CONTOUR_LAYERS;
    const width = (far: number, close: number) => ['interpolate', ['linear'], ['zoom'], 6, far, 9, close] as never;
    const fade = (...appear: number[]) =>
      ['interpolate', ['linear'], ['zoom'], ...appear, CONTOUR_FADE[0], 1, CONTOUR_FADE[1], 0] as never;
    this.map.addLayer(
      {
        id: minor,
        type: 'line',
        source: 'contours',
        filter: ['!', ['get', 'major']] as never,
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: { 'line-color': this.palette.contour, 'line-width': width(0.4, 0.8), 'line-opacity': fade(6.2, 0, 7.4, 1) },
      },
      FIRST_LINE_LAYER,
    );
    this.map.addLayer(
      {
        id: major,
        type: 'line',
        source: 'contours',
        filter: ['get', 'major'] as never,
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: { 'line-color': this.palette.contourMajor, 'line-width': width(0.6, 1.1), 'line-opacity': fade() },
      },
      FIRST_LINE_LAYER,
    );
    this.showContours();
  }

  private showContours(): void {
    if (!this.contours) return;
    const visibility = this.relief && this.raised ? 'visible' : 'none';
    for (const id of CONTOUR_LAYERS) this.map.setLayoutProperty(id, 'visibility', visibility);
  }

  setPalette(palette: MapPalette): void {
    this.palette = palette;
    this.paint(RELIEF_LAYER, shading(palette));
    this.paint(RELIEF_CONTEXT_LAYER, contextShading(palette));
    if (this.walls) {
      this.paint(BLOCK_RELIEF_LAYER, blockShading(palette));
      this.walls.setColors(wallColors(palette));
    }
    if (this.contours) {
      this.map.setPaintProperty(CONTOUR_LAYERS[0], 'line-color', palette.contour);
      this.map.setPaintProperty(CONTOUR_LAYERS[1], 'line-color', palette.contourMajor);
    }
    if (this.raised) this.map.setSky(sky(palette));
  }

  private paint(layer: string, values: HillshadePaint): void {
    for (const [name, value] of Object.entries(values)) this.map.setPaintProperty(layer, name as keyof HillshadePaint, value);
  }

  /**
   * Raise the ground, or let it down. The caller moves the camera to `tilt()`: lowering waits for the camera to look
   * straight down, where the change cannot be seen. Returns false when the view was already the one asked for.
   */
  set3d(on: boolean): boolean {
    if (on === this.raised) return false;
    this.raised = on;
    this.allowTurning(on);
    this.showContours();
    if (on) {
      this.map.off('moveend', this.settle);
      if (!this.map.getTerrain()) this.map.setTerrain({ source: GROUND_SOURCE, exaggeration: EXAGGERATION });
      this.furnish();
      this.map.setSky(sky(this.palette));
      this.grounded = true;
      this.showLayers();
    } else {
      this.map.on('moveend', this.settle);
      // a camera with nowhere to go (already flat, or a view that cannot be fitted) never ends a move: once it is
      // clearly still a frame later, the ground goes down all the same
      requestAnimationFrame(() => {
        if (!this.raised && this.grounded && !this.map.isMoving()) this.settle();
      });
    }
    return true;
  }

  /** What the raised ground has beyond MapLibre's own terrain: a finer mesh, and the data drawn live on it. */
  private furnish(): void {
    // read when the first tile is drawn, so it holds for this terrain; MapLibre's own default otherwise
    if (this.fineMesh && this.map.terrain) this.map.terrain.meshSize = FINE_MESH;
    // under everything else: the terrain's textures, drawn over it, leave the country open
    if (!this.map.getLayer(this.surface.id)) this.map.addLayer(this.surface, GROUND_LAYER);
  }

  /** The map has rebuilt its style and its terrain, which keeps neither custom layers nor the finer mesh. */
  restore(): void {
    if (this.map.getTerrain()) this.furnish();
    if (this.walls && !this.map.getLayer(this.walls.id)) this.map.addLayer(this.walls);
  }

  /** The ground goes flat only once the camera looks straight down, where the change cannot be seen. */
  private readonly settle = (): void => {
    if (this.map.getPitch() > 0.01 || Math.abs(this.map.getBearing()) > 0.01) {
      this.map.easeTo({ ...FLAT, duration: 0 }); // the way down was interrupted
      return;
    }
    this.map.off('moveend', this.settle);
    this.map.setTerrain(null);
    if (this.map.getLayer(this.surface.id)) this.map.removeLayer(this.surface.id);
    this.grounded = false;
    this.showLayers();
  };

  private allowTurning(on: boolean): void {
    const { dragRotate, touchPitch, touchZoomRotate, keyboard } = this.map;
    if (on) {
      dragRotate.enable();
      touchPitch.enable();
      touchZoomRotate.enableRotation();
      keyboard.enableRotation();
    } else {
      dragRotate.disable();
      touchPitch.disable();
      touchZoomRotate.disableRotation();
      keyboard.disableRotation();
    }
  }
}

const shading = (p: MapPalette): HillshadePaint => ({
  'hillshade-shadow-color': p.reliefShadow,
  'hillshade-accent-color': p.reliefShadow,
  'hillshade-highlight-color': p.reliefLight,
});

const wallColors = (p: MapPalette): WallColors => ({ wall: p.blockWall, foot: p.blockFoot, rim: p.blockRim });

const blockShading = (p: MapPalette): HillshadePaint => ({
  'hillshade-shadow-color': p.blockShadow,
  'hillshade-accent-color': p.blockShadow,
  'hillshade-highlight-color': p.blockLight,
});

const contextShading = (p: MapPalette): HillshadePaint => ({
  'hillshade-shadow-color': CONTEXT_LIGHTS.map(() => p.contextShadow),
  'hillshade-highlight-color': CONTEXT_LIGHTS.map(() => p.contextLight),
});

const sky = (p: MapPalette): maplibregl.SkySpecification => ({
  'sky-color': p.sky,
  'horizon-color': p.horizon,
  'fog-color': p.haze,
  'sky-horizon-blend': 0.7,
  'horizon-fog-blend': 0.6,
  'fog-ground-blend': 0.72,
});
