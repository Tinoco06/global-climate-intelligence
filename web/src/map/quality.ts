/**
 * How much the map asks of the device. Only sharpness and effects change: the same data, colours and cells are drawn
 * at every level.
 */
export type QualityLevel = 'high' | 'medium' | 'modest' | 'low';

export interface Quality {
  level: QualityLevel;
  /** upper limit for the canvas pixels per CSS pixel */
  maxPixelRatio: number;
  /** canvas pixels per pixel of the screen, up to that limit */
  sharpness: number;
  /** the 3D ground follows every elevation sample, or every other one */
  fineGround: boolean;
  /** multisampling of the polygon edges; fixed when the canvas is created */
  antialias: boolean;
}

/** From the best down. Only the last one gives up the 3D view, with the relief shading and the glass. */
const LEVELS: readonly Quality[] = [
  { level: 'high', maxPixelRatio: 2, sharpness: 1, fineGround: true, antialias: true },
  { level: 'medium', maxPixelRatio: 1.5, sharpness: 1, fineGround: false, antialias: true },
  { level: 'modest', maxPixelRatio: 1, sharpness: 0.75, fineGround: false, antialias: true },
  { level: 'low', maxPixelRatio: 1, sharpness: 1, fineGround: false, antialias: false },
];
const levelAt = (i: number): Quality => LEVELS[Math.min(i, LEVELS.length - 1)]!;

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
  if (software) return levelAt(3);
  if ((cores !== undefined && cores <= 4) || (memory !== undefined && memory <= 4)) return levelAt(1);
  return levelAt(0);
}

/** Frames this many times too long need more than one step down. */
const FAR_TOO_SLOW = 2;

/** The next level down, for frames that take `excess` times too long. */
export function lowerQuality(q: Quality, excess = 1): Quality {
  const at = LEVELS.findIndex(({ level }) => level === q.level);
  return { ...levelAt(at + (excess > FAR_TOO_SLOW ? 2 : 1)), antialias: q.antialias };
}

/** Canvas pixels per CSS pixel on a screen with `density` pixels of its own per CSS pixel. */
export function pixelRatio({ sharpness, maxPixelRatio }: Quality, density: number): number {
  return Math.min(density * sharpness, maxPixelRatio);
}

/** Drivers that draw without a graphics processor. */
export function isSoftwareRenderer(name: string): boolean {
  return /swiftshader|llvmpipe|software|microsoft basic render/i.test(name);
}

/** The frame time (ms) that four frames in ten must exceed to count as slow. */
const SLOW_FRAME = 26;
/** Some screens, and browsers that save energy, draw 30 times a second at most: there, slow is this many times that pace. */
const SLOW_PACE = 1.5;
/** That pace, ms between two frames: any browser may have it, until it has been seen at rest. */
const SLOWEST_PACE = 1000 / 30;
/** Motion needed before judging, ms, and frames in it at least. */
const ENOUGH_MOTION = 1200;
const ENOUGH_FRAMES = 8;
/** Frames at rest needed to know the browser's own pace. */
const ENOUGH_REST = 20;
/** A longer gap is a hidden tab or a stalled page, not a slow map. */
const GAP = 1000;

const ascending = (times: readonly number[]): number[] => [...times].sort((a, b) => a - b);

/**
 * Watches frame times and says when the device cannot keep up. Movements add up: the slower the device, the fewer
 * frames it draws in each.
 */
export class FrameMeter {
  private motion: number[] = [];
  private calm: number[] = [];
  /** time between two frames when the browser has nothing to wait for, ms */
  private pace = SLOWEST_PACE;

  /** Add one frame time in ms with the map at rest. Returns true once there are enough of them to know the pace. */
  rest(ms: number): boolean {
    if (ms > 0) this.calm.push(ms);
    return this.calm.length >= ENOUGH_REST;
  }

  /**
   * Add one frame time in ms with the map in motion. Returns how many times too long the recent frames took; 0 while
   * there are too few of them, or when six in ten were quick enough. After a verdict the count starts again.
   */
  add(ms: number): number {
    if (!(ms > 0) || ms > GAP) return 0;
    // the shortest times tell the pace: at rest, too, the page may be busy with something else
    if (this.calm.length >= ENOUGH_REST) this.pace = ascending(this.calm)[1]!;
    this.calm = [];
    this.motion.push(ms);
    if (this.motion.length < ENOUGH_FRAMES || this.motion.reduce((a, b) => a + b, 0) < ENOUGH_MOTION) return 0;
    const usual = ascending(this.motion)[Math.floor(this.motion.length * 0.6)]!;
    this.motion = [];
    const limit = Math.max(SLOW_FRAME, SLOW_PACE * this.pace);
    return usual > limit ? usual / limit : 0;
  }
}

/**
 * Longest time for the map alone, ms, in the view it opens with: closer views cost up to twice as much, and the page
 * around the map needs its share of every frame.
 */
export const PREVIEW_FRAME = 20;
/** A graphics card that had nothing to do runs slowly at first: time to give it, ms, and frames at least. */
const WAKE_UP = 150;
const PREVIEW_FRAMES = 3;

/** The quickest of a few frames in a row, ms: as soon as one is quick enough, no more. `draw` returns when a frame is done. */
export function quickestFrame(draw: () => void, clock: () => number = () => performance.now()): number {
  const start = clock();
  let quickest = Infinity;
  for (let drawn = 1; ; drawn++) {
    const before = clock();
    draw();
    const after = clock();
    quickest = Math.min(quickest, after - before);
    if (quickest <= PREVIEW_FRAME || (drawn >= PREVIEW_FRAMES && after - start >= WAKE_UP)) return quickest;
  }
}
