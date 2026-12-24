import { FrameMeter, lowerQuality, PREVIEW_FRAME, quickestFrame, type Quality } from './quality';

/**
 * Keeps the map fluid: lowers its quality while the device cannot keep up with it. It never raises it again in the same
 * visit, or the picture would go to and fro.
 */
export class QualityWatch {
  private readonly meter = new FrameMeter();
  private watching = false;
  private ended = false;

  constructor(
    private readonly isMoving: () => boolean,
    private readonly quality: () => Quality,
    private readonly lower: (quality: Quality) => void,
  ) {}

  /**
   * Before the map is seen: draw it against the clock, and lower the quality until it is quick enough. The first
   * movement is fluid then on a slow device too. `draw` draws the map once and returns when that is done.
   */
  preview(draw: () => void): void {
    for (let quality = this.quality(); quality.level !== 'low'; ) {
      const excess = quickestFrame(draw) / PREVIEW_FRAME;
      if (excess <= 1) return;
      quality = lowerQuality(quality, excess);
      this.lower(quality);
    }
  }

  /**
   * Time the frames from now until the map has come to rest, and a few more to learn the browser's own pace. Less
   * sharpness and detail help at once; the step that changes the view waits for the end of the movement.
   */
  watch(): void {
    if (this.watching || this.ended || this.quality().level === 'low') return;
    this.watching = true;
    let last: number | null = null;
    let flat: Quality | null = null;
    // the time the browser gives a frame, not the clock: a page busy with something else calls late, now and then
    const step = (now: number): void => {
      if (this.ended) return;
      const ms = last === null ? 0 : now - last;
      last = now;
      if (this.isMoving()) {
        const excess = this.meter.add(ms);
        const next = excess > 0 ? lowerQuality(this.quality(), excess) : null;
        if (next?.level === 'low') flat = next;
        else if (next) this.lower(next);
      } else if (flat || this.meter.rest(ms)) {
        this.watching = false;
        if (flat) this.lower(flat);
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** The map is gone. */
  end(): void {
    this.ended = true;
  }
}
