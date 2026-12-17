import type { Theme } from '../prefs';

/**
 * Map colours per theme. Only the data carries colour (catalog classes and outlook ramps, identical in both
 * themes); geography is drawn in the interface's neutrals and the instrument accent outlines Honduras.
 * Values follow the CSS tokens in styles/tokens.css.
 */
export interface MapPalette {
  ocean: string;
  graticule: string;
  context: string;
  contextLine: string;
  land: string;
  deptLine: string;
  outline: string;
  outlineGlow: string;
  hover: string;
  selected: string;
  selectedHalo: string;
  mask: string;
  cellSel: string;
  cellSelHalo: string;
  outlookGrid: string;
}

export const MAP_PALETTES: Readonly<Record<Theme, MapPalette>> = {
  dark: {
    ocean: '#04070b',
    graticule: 'rgba(140, 170, 200, 0.075)',
    context: '#0c131b',
    contextLine: '#223040',
    land: '#121b25',
    deptLine: 'rgba(4, 8, 12, 0.55)',
    outline: '#62d3e6',
    outlineGlow: 'rgba(98, 211, 230, 0.3)',
    hover: '#f2f6f9',
    selected: '#62d3e6',
    selectedHalo: 'rgba(4, 7, 11, 0.9)',
    mask: 'rgba(4, 7, 11, 0.68)',
    cellSel: '#ffffff',
    cellSelHalo: '#04070b',
    outlookGrid: 'rgba(4, 8, 12, 0.28)',
  },
  light: {
    ocean: '#d3dde6',
    graticule: 'rgba(18, 42, 62, 0.07)',
    context: '#eef2f4',
    contextLine: '#bccad5',
    land: '#e4e9ed',
    deptLine: 'rgba(13, 27, 39, 0.4)',
    outline: '#08778a',
    outlineGlow: 'rgba(8, 119, 138, 0.2)',
    hover: '#0d1b27',
    selected: '#08778a',
    selectedHalo: 'rgba(255, 255, 255, 0.95)',
    mask: 'rgba(233, 238, 242, 0.74)',
    cellSel: '#0d1b27',
    cellSelHalo: '#ffffff',
    outlookGrid: 'rgba(13, 27, 39, 0.22)',
  },
};
