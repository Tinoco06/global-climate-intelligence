import type { Legend } from '../types';
import { domainFraction } from '../domain/spiRamp';
import type { RenderMode } from './options';

/** Where an edge between classes sits on the legend bar (0–1): along the value axis, or between two equal segments. */
export function edgePosition(legend: Legend, index: number, render: RenderMode): number {
  const edge = legend.classes[index]?.max;
  if (render === 'smooth' && typeof edge === 'number') return domainFraction(edge);
  return (index + 1) / legend.classes.length;
}

/**
 * Whether an edge between classes has its number written under the bar. Between equal segments every edge has room.
 * Along the value axis the half-unit edges (±1.5) sit half a unit from their neighbours, too close for a number: only
 * the whole values are written, and the other edges stay notches on the bar. The open end of the scale has no number.
 */
export function edgeLabeled(legend: Legend, index: number, render: RenderMode): boolean {
  const edge = legend.classes[index]?.max;
  if (typeof edge !== 'number') return false;
  return render === 'native' || Number.isInteger(edge);
}

/**
 * Where a cell's value sits on the legend bar (0–1). In the native view it stays inside the segment of the class the
 * engine gave it, which was decided on the unrounded value: the mark can never point at another class.
 */
export function valuePosition(legend: Legend, value: number, classIndex: number, render: RenderMode): number {
  if (render === 'smooth') return domainFraction(value);
  const c = legend.classes[classIndex];
  const within = c && c.min !== null && c.max !== null ? (value - c.min) / (c.max - c.min) : 0.5;
  return (classIndex + Math.min(0.95, Math.max(0.05, within))) / legend.classes.length;
}
