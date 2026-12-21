/**
 * How much the map asks of the device. Only sharpness and effects change: the same data, colours and cells are drawn
 * at every level.
 */
export type QualityLevel = 'high' | 'medium' | 'low';

export interface Quality {
  level: QualityLevel;
  /** upper limit for the canvas pixels per CSS pixel */
  maxPixelRatio: number;
  /** multisampling of the polygon edges; fixed when the canvas is created */
  antialias: boolean;
}

const LEVELS: Readonly<Record<QualityLevel, Quality>> = {
  high: { level: 'high', maxPixelRatio: 2, antialias: true },
  medium: { level: 'medium', maxPixelRatio: 1.5, antialias: true },
  low: { level: 'low', maxPixelRatio: 1, antialias: false },
};

export interface Device {
  /** logical processors, when the browser tells */
  cores?: number;
  /** gigabytes of memory, when the browser tells */
  memory?: number;
  /** the graphics driver runs on the processor */
  software?: boolean;
}

/** Starting level. Unknown hardware starts high: measured frames lower it if needed. */
export function initialQuality({ cores, memory, software }: Device): Quality {
  if (software) return LEVELS.low;
  if ((cores !== undefined && cores <= 4) || (memory !== undefined && memory <= 4)) return LEVELS.medium;
  return LEVELS.high;
}

export function lowerQuality(q: Quality): Quality {
  return q.level === 'high' ? { ...LEVELS.medium, antialias: q.antialias } : { ...LEVELS.low, antialias: q.antialias };
}

/** Drivers that draw without a graphics processor. */
export function isSoftwareRenderer(name: string): boolean {
  return /swiftshader|llvmpipe|software|microsoft basic render/i.test(name);
}

/** Frames needed before judging, and the frame time (ms) that most of them must exceed to count as slow. */
const ENOUGH_FRAMES = 45;
const SLOW_FRAME = 26;
/** A longer gap is a hidden tab or a stalled page, not a slow map. */
const GAP = 400;

/** Watches frame times while the map moves and says when the device cannot keep up. */
export class FrameMeter {
  private frames: number[] = [];

  /** Add one frame time in ms. Returns true when the recent motion was slow; the count then starts again. */
  add(ms: number): boolean {
    if (!(ms > 0) || ms > GAP) return false;
    this.frames.push(ms);
    if (this.frames.length < ENOUGH_FRAMES) return false;
    const sorted = [...this.frames].sort((a, b) => a - b);
    this.frames = [];
    return (sorted[Math.floor(sorted.length * 0.6)] ?? 0) > SLOW_FRAME;
  }
}
