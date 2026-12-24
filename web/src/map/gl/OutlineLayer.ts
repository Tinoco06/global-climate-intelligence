import type * as maplibregl from 'maplibre-gl';
import { easeInOutCubic } from '../../motion';
import type { Ring } from '../geometry';
import { borderPieces, lookupScale, REACH, type BorderPieces } from './borders';
import { mixColor, parseColor, type Rgba } from './color';
import { groundFrame } from './ground';
import { OutlineGpu, type OutlineTarget, type Stroke } from './OutlineGpu';
import type { MercatorBox } from './surface';
import { Eased } from './transition';

export interface OutlineColors {
  /** the department under the pointer */
  hover: string;
  /** the chosen departments, and the soft band under their outline */
  selected: string;
  selectedHalo: string;
}

interface Options {
  id: string;
  /** the outer rings of every department */
  rings: ReadonlyMap<string, readonly Ring[]>;
  colors: OutlineColors;
}

type Colors = Readonly<Record<keyof OutlineColors, Rgba>>;

/** Line widths in map pixels, seeing the whole country and seeing one department, and the zooms of the two views. */
const WIDTH = { hover: [1.1, 1.5], selected: [1.5, 2], halo: [4, 5] } as const;
const [COUNTRY_ZOOM, DEPARTMENT_ZOOM] = [5.5, 9] as const;
const HALO_BLUR = 1;

const widthAt = ([far, close]: readonly [number, number], zoom: number): number =>
  far + (close - far) * Math.min(1, Math.max(0, (zoom - COUNTRY_ZOOM) / (DEPARTMENT_ZOOM - COUNTRY_ZOOM)));

/**
 * The outlines that answer the reader: the department under the pointer and the chosen ones, drawn along their border
 * once and then still. They are drawn live over everything the map prints on the ground, flat or in 3D: as lines of
 * the map's own style, each change would draw every texture of the terrain again.
 */
export class OutlineLayer implements maplibregl.CustomLayerInterface {
  readonly id: string;
  readonly type = 'custom' as const;
  /** in 3D the ground in front hides the lines behind it */
  readonly renderingMode = '3d' as const;

  private map: maplibregl.Map | null = null;
  private gpu: OutlineGpu | null = null;
  private broken = false;
  private readonly pieces = new Map<string, BorderPieces | null>();
  private hover: string | null = null;
  private selected: readonly string[] = [];
  private trace = { start: 0, ms: 0 };
  private from: Colors;
  private to: Colors;
  /** from the colours of one theme to those of the other */
  private readonly fade = new Eased(1);

  constructor(private readonly options: Options) {
    this.id = options.id;
    this.from = this.to = readColors(options.colors);
  }

  // ---- what to show

  setHover(id: string | null): void {
    if (id === this.hover) return;
    this.hover = id;
    this.map?.triggerRepaint();
  }

  /** Outline these departments, along their borders over `ms` (0: at once). */
  select(ids: readonly string[], ms: number): void {
    if (ids.join() === this.selected.join()) return;
    this.selected = [...ids];
    this.trace = { start: performance.now(), ms };
    this.map?.triggerRepaint();
  }

  setColors(colors: OutlineColors, ms: number): void {
    const now = performance.now();
    this.from = this.colorsNow();
    this.to = readColors(colors);
    this.fade.set(0, now, 0);
    this.fade.set(1, now, ms);
    this.map?.triggerRepaint();
  }

  // ---- MapLibre custom layer

  onAdd(map: maplibregl.Map): void {
    this.map = map;
    map.on('webglcontextlost', this.forget);
    map.triggerRepaint();
  }

  onRemove(map: maplibregl.Map): void {
    map.off('webglcontextlost', this.forget);
    this.gpu?.dispose();
    this.gpu = null;
    this.map = null;
  }

  /**
   * The map says that its context is lost, also when it only starts its workers anew. In that case it drops its custom
   * layers without a call to `onRemove`: what was made is still there to be freed. When the browser did take the
   * context, `onRemove` has come before this.
   */
  private readonly forget = (): void => {
    this.gpu?.dispose();
    this.gpu = null;
  };

  render(gl: WebGL2RenderingContext, input: maplibregl.CustomRenderMethodInput): void {
    const { map } = this;
    if (!map || this.broken) return;
    const now = performance.now();
    const fading = this.fade.update(now);
    const progress = this.progress(now);
    const zoom = map.getZoom();
    const lines = this.lines(progress, zoom);
    try {
      // where everything goes first: finding the ground may still upload elevation through MapLibre
      const targets = lines.map(({ pieces }) => targetOf(map, input, pieces, zoom));
      const gpu = (this.gpu ??= new OutlineGpu(gl)); // on the first frame, before there is anything to outline
      lines.forEach(({ pieces, stroke }, i) => {
        const target = targets[i];
        if (target) gpu.draw(pieces, stroke, zoom, target);
      });
    } catch (e) {
      if (gl.isContextLost()) return; // drawn again on the next context
      this.broken = true;
      console.warn('The outlines of the departments cannot be drawn here; the map goes on without them.', e);
      return;
    }
    if (fading || progress < 1) map.triggerRepaint();
  }

  // ---- this instant

  /** Share of the chosen outline drawn by now. */
  private progress(now: number): number {
    const { start, ms } = this.trace;
    return ms > 0 && this.selected.length ? easeInOutCubic(Math.min(1, (now - start) / ms)) : 1;
  }

  /** The lines to draw, bottom to top. */
  private lines(progress: number, zoom: number): { pieces: BorderPieces; stroke: Stroke }[] {
    const colors = this.colorsNow();
    const covered = progress >= 1 && this.hover !== null && this.selected.includes(this.hover);
    const hover = this.hover === null || covered ? null : this.piecesOf([this.hover]);
    const selected = this.piecesOf(this.selected);
    const halo = { color: colors.selectedHalo, width: widthAt(WIDTH.halo, zoom), blur: HALO_BLUR };
    return [
      ...(hover ? [{ pieces: hover, stroke: { color: colors.hover, width: widthAt(WIDTH.hover, zoom), halo: null, progress: 1 } }] : []),
      ...(selected ? [{ pieces: selected, stroke: { color: colors.selected, width: widthAt(WIDTH.selected, zoom), halo, progress } }] : []),
    ];
  }

  private piecesOf(ids: readonly string[]): BorderPieces | null {
    const key = ids.join();
    let pieces = this.pieces.get(key);
    if (pieces === undefined) {
      pieces = borderPieces(ids.flatMap((id) => this.options.rings.get(id) ?? []));
      this.pieces.set(key, pieces);
    }
    return pieces;
  }

  private colorsNow(): Colors {
    const now = (name: keyof OutlineColors) => mixColor(this.from[name], this.to[name], this.fade.value);
    return { hover: now('hover'), selected: now('selected'), selectedHalo: now('selectedHalo') };
  }
}

const readColors = (c: OutlineColors): Colors => ({
  hover: parseColor(c.hover),
  selected: parseColor(c.selected),
  selectedHalo: parseColor(c.selectedHalo),
});

/** The flat map, or the 3D ground around these borders; null while there is no ground to draw on. */
function targetOf(map: maplibregl.Map, input: maplibregl.CustomRenderMethodInput, { box }: BorderPieces, zoom: number): OutlineTarget | null {
  if (!map.terrain) return { matrix: input.defaultProjectionData.mainMatrix };
  const room = REACH / lookupScale(box, zoom);
  const around: MercatorBox = [box[0] - room, box[1] - room, box[2] + room, box[3] + room];
  const ground = groundFrame(map, input, around);
  return ground && { ground };
}
