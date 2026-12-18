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
  /** terrain shading over Honduras: neutral, so that it never shifts a data colour */
  reliefShadow: string;
  reliefLight: string;
  /** terrain shading of the ground around Honduras, where there is no data: stronger, lit on the ridges */
  contextShadow: string;
  contextLight: string;
  /** the 3D model of the country: its sides (in full light, at the foot, the hairline along the top), and the stronger shading of its ground */
  blockWall: string;
  blockFoot: string;
  blockRim: string;
  blockShadow: string;
  blockLight: string;
  /** elevation contour lines of the 3D view, and the highlighted ones */
  contour: string;
  contourMajor: string;
  /** sky, horizon and distance haze of the 3D view */
  sky: string;
  horizon: string;
  haze: string;
}

export const MAP_PALETTES: Readonly<Record<Theme, MapPalette>> = {
  dark: {
    ocean: '#060c11',
    graticule: 'rgba(150, 182, 212, 0.07)',
    context: '#0e1820',
    contextLine: 'rgba(140, 170, 192, 0.28)',
    land: '#16222c',
    deptLine: 'rgba(10, 15, 21, 0.5)',
    outline: 'rgba(232, 240, 247, 0.82)',
    outlineHalo: 'rgba(4, 8, 13, 0.6)',
    landShadow: 'rgba(0, 0, 0, 0.55)',
    hover: 'rgba(255, 255, 255, 0.92)',
    selected: '#ffffff',
    selectedHalo: 'rgba(4, 8, 13, 0.78)',
    mask: '#060c11',
    cellSel: '#ffffff',
    cellSelHalo: '#04070b',
    cellLine: 'rgba(10, 15, 21, 0.3)',
    hoverCell: 'rgba(255, 255, 255, 0.95)',
    hoverCellRing: 'rgba(6, 10, 15, 0.7)',
    noData: '#1c2732',
    noDataLine: '#5d6e7e',
    reliefShadow: 'rgba(0, 4, 10, 0.34)',
    reliefLight: 'rgba(226, 238, 250, 0.07)',
    contextShadow: 'rgba(0, 3, 8, 0.62)',
    contextLight: 'rgba(176, 212, 234, 0.3)',
    blockWall: '#2f4150',
    blockFoot: '#0b131a',
    blockRim: 'rgba(220, 236, 250, 0.55)',
    blockShadow: 'rgba(0, 4, 10, 0.46)',
    blockLight: 'rgba(236, 244, 252, 0.16)',
    contour: 'rgba(214, 232, 246, 0.13)',
    contourMajor: 'rgba(214, 232, 246, 0.3)',
    sky: '#04080c',
    horizon: '#123038',
    haze: '#0a161e',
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
    contextShadow: 'rgba(28, 46, 64, 0.42)',
    contextLight: 'rgba(255, 255, 255, 0.55)',
    blockWall: '#c3cfd8',
    blockFoot: '#8496a3',
    blockRim: 'rgba(255, 255, 255, 0.9)',
    blockShadow: 'rgba(38, 54, 70, 0.38)',
    blockLight: 'rgba(255, 255, 255, 0.36)',
    contour: 'rgba(18, 38, 56, 0.14)',
    contourMajor: 'rgba(18, 38, 56, 0.3)',
    sky: '#c3d4e1',
    horizon: '#e6eef3',
    haze: '#d3e0ea',
  },
};
