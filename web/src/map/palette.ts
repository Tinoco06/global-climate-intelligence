import type { Theme } from '../prefs';

/**
 * Map colours per theme. Only the data carries colour (catalog classes and outlook ramps, identical in both
 * themes); geography is drawn in neutrals so nothing around the data can be read as data. Outlines are light on dark
 * and dark on light, always over a thin halo of the opposite tone: they stay visible on every class colour without
 * glowing or growing thick.
 */
export interface MapPalette {
  ocean: string;
  graticule: string;
  /** neighbouring countries */
  context: string;
  contextLine: string;
  /** Honduras under the data */
  land: string;
  deptLine: string;
  outline: string;
  outlineHalo: string;
  /** soft shadow under the coast and border: Honduras lifted a little off the map */
  landShadow: string;
  hover: string;
  selected: string;
  selectedHalo: string;
  /** veil over departments out of focus */
  mask: string;
  cellSel: string;
  cellSelHalo: string;
  /** hairline between native cells, once they are large enough */
  cellLine: string;
  /** outline of the cell under the pointer, and the thin ring inside it */
  hoverCell: string;
  hoverCellRing: string;
  /** ground and hatch of an area without data */
  noData: string;
  noDataLine: string;
  /** terrain shading */
  reliefShadow: string;
  reliefLight: string;
  /** horizon of the 3D view */
  sky: string;
  haze: string;
}

export const MAP_PALETTES: Readonly<Record<Theme, MapPalette>> = {
  dark: {
    ocean: '#07101a',
    graticule: 'rgba(150, 182, 212, 0.07)',
    context: '#101a25',
    contextLine: 'rgba(140, 166, 190, 0.3)',
    land: '#1a2530',
    deptLine: 'rgba(10, 15, 21, 0.5)',
    outline: 'rgba(232, 240, 247, 0.82)',
    outlineHalo: 'rgba(4, 8, 13, 0.6)',
    landShadow: 'rgba(0, 0, 0, 0.55)',
    hover: 'rgba(255, 255, 255, 0.92)',
    selected: '#ffffff',
    selectedHalo: 'rgba(4, 8, 13, 0.78)',
    mask: '#07101a',
    cellSel: '#ffffff',
    cellSelHalo: '#04070b',
    cellLine: 'rgba(10, 15, 21, 0.3)',
    hoverCell: 'rgba(255, 255, 255, 0.95)',
    hoverCellRing: 'rgba(6, 10, 15, 0.7)',
    noData: '#1c2732',
    noDataLine: '#5d6e7e',
    reliefShadow: 'rgba(0, 4, 10, 0.34)',
    reliefLight: 'rgba(226, 238, 250, 0.07)',
    sky: '#0b1826',
    haze: '#0a1522',
  },
  light: {
    ocean: '#d9e4ec',
    graticule: 'rgba(18, 42, 62, 0.08)',
    context: '#eff3f5',
    contextLine: 'rgba(70, 96, 118, 0.42)',
    land: '#e6ebee',
    deptLine: 'rgba(13, 27, 39, 0.36)',
    outline: 'rgba(13, 27, 39, 0.82)',
    outlineHalo: 'rgba(255, 255, 255, 0.7)',
    landShadow: 'rgba(16, 34, 52, 0.22)',
    hover: 'rgba(8, 18, 28, 0.9)',
    selected: '#08131c',
    selectedHalo: 'rgba(255, 255, 255, 0.92)',
    mask: '#eaf0f4',
    cellSel: '#08131c',
    cellSelHalo: '#ffffff',
    cellLine: 'rgba(13, 27, 39, 0.2)',
    hoverCell: 'rgba(8, 18, 28, 0.92)',
    hoverCellRing: 'rgba(255, 255, 255, 0.8)',
    noData: '#e3e9ed',
    noDataLine: '#94a3af',
    reliefShadow: 'rgba(38, 54, 70, 0.26)',
    reliefLight: 'rgba(255, 255, 255, 0.22)',
    sky: '#c3d4e1',
    haze: '#d3e0ea',
  },
};
