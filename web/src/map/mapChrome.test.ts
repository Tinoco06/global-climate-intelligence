import { describe, expect, it } from 'vitest';
import { modeSwitchState, rangeFill, view3dOf } from './mapChrome';

const ready = { can3d: true, hasTerrain: true, paused: false };

describe('map mode switch', () => {
  it('shows the reader the view they chose while both views are available', () => {
    expect(modeSwitchState({ ...ready, view3d: true })).toEqual({ value: '3d', flat: null });
    expect(modeSwitchState({ ...ready, view3d: false })).toEqual({ value: '2d', flat: null });
  });

  it('stays on 2D, whatever was chosen, when the map cannot tilt, and says why', () => {
    expect(modeSwitchState({ view3d: true, can3d: false, hasTerrain: false, paused: false })).toEqual({ value: '2d', flat: 'noTerrain' });
    expect(modeSwitchState({ view3d: true, can3d: false, hasTerrain: true, paused: true })).toEqual({ value: '2d', flat: 'paused' });
    expect(modeSwitchState({ view3d: true, can3d: false, hasTerrain: true, paused: false })).toEqual({ value: '2d', flat: 'compare' });
  });

  it('names the missing elevation first: without it no other reason matters', () => {
    expect(modeSwitchState({ view3d: false, can3d: false, hasTerrain: false, paused: true }).flat).toBe('noTerrain');
  });

  it('turns the chosen option into the 3D flag of the map options', () => {
    expect(view3dOf('3d')).toBe(true);
    expect(view3dOf('2d')).toBe(false);
  });
});

describe('range fill', () => {
  it('gives the share of the track left of the thumb, in percent', () => {
    expect(rangeFill(35, 35, 100)).toBe(0);
    expect(rangeFill(100, 35, 100)).toBe(100);
    expect(rangeFill(67.5, 35, 100)).toBe(50);
  });

  it('stays on the track for values outside it and for an empty range', () => {
    expect(rangeFill(10, 35, 100)).toBe(0);
    expect(rangeFill(140, 35, 100)).toBe(100);
    expect(rangeFill(50, 50, 50)).toBe(0);
  });
});
