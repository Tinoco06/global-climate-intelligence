/**
 * Pure rules of the map tools. The two map modes draw the same published values: "3D Terreno" tilts the camera over
 * the relief, "2D Científico" looks straight down. Neither changes a value, a class, a date or a statistic.
 */

export type MapModeValue = '3d' | '2d';

/** Why the map stays flat: no elevation package, the side-by-side comparison, or a device that cannot keep up. */
export type FlatReason = 'noTerrain' | 'compare' | 'paused';

export interface ModeSwitchInput {
  /** the reader's choice, kept in the map options */
  view3d: boolean;
  /** whether the map can tilt now */
  can3d: boolean;
  /** whether this copy of GCI was published with elevation */
  hasTerrain: boolean;
  /** the device cannot keep up: relief and 3D wait */
  paused: boolean;
}

export interface ModeSwitchState {
  /** the option shown as chosen */
  value: MapModeValue;
  /** null while the reader can choose; otherwise why the map stays flat */
  flat: FlatReason | null;
}

/**
 * What the mode switch shows. While the map cannot tilt it shows 2D, the view actually drawn, and keeps the reader's
 * choice in the options for when 3D comes back. A missing elevation package is named first: no other reason matters.
 */
export function modeSwitchState({ view3d, can3d, hasTerrain, paused }: ModeSwitchInput): ModeSwitchState {
  if (can3d) return { value: view3d ? '3d' : '2d', flat: null };
  const flat: FlatReason = !hasTerrain ? 'noTerrain' : paused ? 'paused' : 'compare';
  return { value: '2d', flat };
}

/** The 3D flag of the map options for a chosen mode. */
export function view3dOf(mode: MapModeValue): boolean {
  return mode === '3d';
}

/** Share of a slider's track left of its thumb, 0–100, for the filled part of the track. */
export function rangeFill(value: number, min: number, max: number): number {
  if (!(max > min)) return 0;
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}
