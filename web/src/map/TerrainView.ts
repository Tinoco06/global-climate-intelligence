import type * as maplibregl from 'maplibre-gl';
import { easeInOutCubic } from '../motion';
import { FIRST_LINE_LAYER, RELIEF_LAYER } from './layers';
import type { MapPalette } from './palette';
import { DEM_SCHEME, EXAGGERATION, type TerrainIndex } from './terrain';

/** The shading and the 3D ground each need their own source: they ask for tiles at different zooms. */
const SHADE_SOURCE = 'dem-shade';
const GROUND_SOURCE = 'dem-ground';
/** How the 3D view opens: tilted, and turned a little so that the ranges show their slopes. */
const TILT = { pitch: 50, bearing: -14 } as const;
const FLAT = { pitch: 0, bearing: 0 } as const;
/** Light from the north-west, the usual direction in cartography. */
const SUN = 315;
/**
 * The shading spreads each elevation tile over twice its size on screen: a quarter of the tiles to load and light, and
 * softer shading, which suits a backdrop under the data. The 3D ground keeps the full detail.
 */
const SHADE_STRETCH = 2;

export interface Tilt {
  pitch: number;
  bearing: number;
}

/** Relief shading and the 3D view. Both come from the elevation package and change nothing in the climate data. */
export class TerrainView {
  private tilted = false;

  constructor(
    private readonly map: maplibregl.Map,
    index: TerrainIndex,
    private palette: MapPalette,
  ) {
    for (const [id, stretch] of [
      [SHADE_SOURCE, SHADE_STRETCH],
      [GROUND_SOURCE, 1],
    ] as const) {
      map.addSource(id, {
        type: 'raster-dem',
        encoding: 'terrarium',
        tiles: [`${DEM_SCHEME}://{z}/{x}/{y}`],
        tileSize: index.tileSize * stretch,
        minzoom: index.minZoom,
        maxzoom: index.maxZoom,
        bounds: index.bounds,
      });
    }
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
  }

  /** Camera angles of the current view. */
  get tilt(): Tilt {
    return this.tilted ? TILT : FLAT;
  }

  setRelief(on: boolean): void {
    this.map.setLayoutProperty(RELIEF_LAYER, 'visibility', on ? 'visible' : 'none');
  }

  setPalette(palette: MapPalette): void {
    this.palette = palette;
    for (const [name, value] of Object.entries(shading(palette))) this.map.setPaintProperty(RELIEF_LAYER, name as keyof ReturnType<typeof shading>, value);
    if (this.tilted) this.map.setSky(sky(palette));
  }

  /** Raise the ground and tilt, or lie flat again with north up. The map can only be turned by hand in 3D. */
  set3d(on: boolean, ms: number): void {
    if (on === this.tilted) return;
    this.tilted = on;
    this.allowTurning(on);
    if (on) {
      this.map.off('moveend', this.settle);
      this.map.setTerrain({ source: GROUND_SOURCE, exaggeration: EXAGGERATION });
      this.map.setSky(sky(this.palette));
    } else {
      this.map.on('moveend', this.settle);
    }
    this.map.easeTo({ ...this.tilt, duration: ms, easing: easeInOutCubic, essential: true });
  }

  /** The ground goes flat only once the camera looks straight down, where the change cannot be seen. */
  private readonly settle = (): void => {
    if (this.map.getPitch() > 0.01 || Math.abs(this.map.getBearing()) > 0.01) {
      this.map.easeTo({ ...FLAT, duration: 0 }); // the way down was interrupted
      return;
    }
    this.map.off('moveend', this.settle);
    this.map.setTerrain(null);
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

const shading = (p: MapPalette) => ({
  'hillshade-shadow-color': p.reliefShadow,
  'hillshade-accent-color': p.reliefShadow,
  'hillshade-highlight-color': p.reliefLight,
});

const sky = (p: MapPalette): maplibregl.SkySpecification => ({
  'sky-color': p.sky,
  'horizon-color': p.haze,
  'fog-color': p.haze,
  'sky-horizon-blend': 0.6,
  'horizon-fog-blend': 0.7,
  'fog-ground-blend': 0.85,
});
