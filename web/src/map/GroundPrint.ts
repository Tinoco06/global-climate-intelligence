import type * as maplibregl from 'maplibre-gl';

/**
 * How a change is printed. One that shows all over the ground is printed on the `whole` of it in every frame: at
 * different stages its pieces would stand out against each other. Thin lines can take it `in turns`, a few pieces in
 * every frame, which leaves a flight fluid.
 */
type Pace = 'whole' | 'in turns';

/** Pieces of ground printed in one frame when they take turns: each costs about an eighth of what the frame does. */
const PIECES = 3;

/**
 * Keeps what is printed on the raised ground up to date while its paint changes over time. MapLibre 6.22 prints the flat
 * layers into one texture for each piece of ground. It prints them again when a change of colour or opacity starts, and
 * then not before the camera has come to rest at another zoom: the ground would go on showing how the change started.
 */
export class GroundPrint {
  private pace: Pace | null = null;
  /** frames seen so far, and the last of them after which the paint was still changing */
  private frame = 0;
  private changing = 0;
  /** the frame in which each piece of ground in view was printed, by its tile */
  private printed: ReadonlyMap<string, number> = new Map();

  constructor(private readonly map: maplibregl.Map) {}

  /** To be called with a change of paint: the ground follows it to its end. */
  follow(pace: Pace): void {
    if (this.pace === null) this.map.on('render', this.renew);
    if (this.pace !== 'whole') this.pace = pace;
  }

  private rest(): void {
    this.map.off('render', this.renew);
    this.pace = null;
    this.printed = new Map();
  }

  /** After each frame: let go of the prints that show an earlier stage, so that the map makes them anew in the next. */
  private readonly renew = (): void => {
    this.frame++;
    const running = this.map.style.hasTransitions();
    if (running) this.changing = this.frame;
    const ground = this.map.terrain?.tileManager;
    const pieces = (ground?.getRenderableTiles() ?? []).map(({ tileID }) => ({ tileID, at: this.printed.get(tileID.key) ?? this.frame }));
    const old = pieces.filter(({ at }) => at <= this.changing).sort((a, b) => a.at - b.at);
    const next = this.pace === 'whole' ? old : old.slice(0, PIECES);
    for (const { tileID } of next) ground?.releaseRTT(tileID);
    this.printed = new Map(pieces.map((piece) => [piece.tileID.key, next.includes(piece) ? this.frame + 1 : piece.at]));
    if (running) return; // the map draws the next frame by itself
    if (next.length) this.map.triggerRepaint();
    else this.rest();
  };
}
