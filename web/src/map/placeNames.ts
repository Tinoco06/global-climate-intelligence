import type { Position } from '../domain/labels';

/**
 * Names around Honduras, for orientation only. Each has a few positions where its name may stand, in order of
 * preference, so that it stays readable as the map moves. Positions are typographic, not data.
 */
export interface PlaceName {
  id: 'GTM' | 'SLV' | 'NIC' | 'BLZ' | 'MEX' | 'caribbean' | 'pacific' | 'fonseca' | 'hondurasGulf';
  kind: 'land' | 'sea';
  at: readonly Position[];
  /** zoom levels at which the name helps */
  from: number;
  to: number;
}

export const PLACE_NAMES: readonly PlaceName[] = [
  { id: 'caribbean', kind: 'sea', at: [[-84.6, 16.75], [-86.2, 17.3], [-83.2, 16.4], [-82.4, 15.2]], from: 0, to: 8.6 },
  { id: 'pacific', kind: 'sea', at: [[-89.2, 12.55], [-88.4, 12.4], [-90.6, 13.2]], from: 0, to: 8.6 },
  { id: 'NIC', kind: 'land', at: [[-85.3, 13.35], [-85.2, 12.7], [-86.3, 13.05], [-84.4, 14.0]], from: 0, to: 9.4 },
  { id: 'GTM', kind: 'land', at: [[-90.2, 15.1], [-89.75, 14.9], [-89.9, 15.6], [-89.6, 14.55]], from: 0, to: 9.4 },
  { id: 'SLV', kind: 'land', at: [[-88.75, 13.62], [-89.2, 13.8], [-88.2, 13.55]], from: 0, to: 9.4 },
  { id: 'BLZ', kind: 'land', at: [[-88.7, 17.2], [-88.75, 16.6]], from: 0, to: 9 },
  { id: 'MEX', kind: 'land', at: [[-91.6, 17.2]], from: 0, to: 7 },
  { id: 'hondurasGulf', kind: 'sea', at: [[-87.75, 16.08], [-88.1, 16.0]], from: 6.9, to: 10 },
  { id: 'fonseca', kind: 'sea', at: [[-87.78, 13.16], [-87.7, 13.22]], from: 7.4, to: 11 },
];
