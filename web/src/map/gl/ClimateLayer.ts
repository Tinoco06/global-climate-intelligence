import type * as maplibregl from 'maplibre-gl';
import type { FieldData } from '../fields';
import { ClimateGpu, type ClimateShapes, type Ramp } from './ClimateGpu';
import { mixColor, parseColor, type Rgba } from './color';
import { groundFrame } from './ground';
import { claimGround, releaseGround } from './groundMesh';
import type { Mesh } from './mesh';
import { HATCH_PERIOD } from './shaders';
import { meshBox } from './surface';
import { Eased, FieldTransition, type FieldView, type Slot, type TransitionTiming } from './transition';

export type Pane = 'left' | 'right';

/** Map colours the layer needs; the data's own colours always come from the field. */
export interface ClimateColors {
  /** the country's ground, under the data */
  land: string;
  /** ground of a no-data area and the lines hatched over it */
  noData: string;
  noDataLine: string;
  /** hairline between native cells */
  cellLine: string;
  /** outline of the cell under the pointer, and the thin ring inside it */
  hoverCell: string;
  hoverCellRing: string;
  /** veil over the departments out of focus */
  mask: string;
}

export interface HoverCell {
  pane: Pane;
  field: string;
  cell: number;
}

interface Options {
  id: string;
  country: Mesh;
  departments: ReadonlyMap<string, Mesh>;
  field: (id: string) => FieldData | null;
  /** continuous ramp of the smooth view and the value range it covers */
  ramp: Ramp;
  colors: ClimateColors;
  /** the layer cannot draw on this device; called once */
  onError: (e: Error) => void;
}

/** One target to draw into: the screen, or one square of terrain. */
export interface Target {
  matrix: Float32Array;
  dpr: number;
  anchor: number;
  width: number;
  height: number;
  flat: boolean;
}

/** What one side of the map shows at this instant: published dates of one dataset, and how visible they are. */
export interface PaneState {
  field: FieldData;
  slots: readonly Slot[];
  alpha: number;
  /** the cell under the pointer, as column and row */
  hover: readonly [number, number] | null;
}

/** How the data is drawn at this instant, whatever it is drawn on. */
export interface Look {
  smooth: number;
  bicubic: boolean;
  /** the opening's disc: centre and radius in degrees; a negative radius shows everything */
  reveal: readonly [lon: number, lat: number, radius: number];
  colors: Record<keyof ClimateColors, Rgba>;
  /** strength of the veil over each department */
  dim: ReadonlyMap<string, number>;
}

/** Matrix from normalised Web Mercator to the clip space of one tile (south-west corner at −1, −1). */
export function tileMatrix({ z, x, y }: { z: number; x: number; y: number }): Float32Array {
  const s = 2 ** (z + 1);
  return Float32Array.of(s, 0, 0, 0, 0, -s, 0, 0, 0, 0, 1, 0, -(2 * x + 1), 2 * y + 1, 0, 1);
}

/**
 * Draws the climate data on the GPU: the country polygon filled from textures that hold every published date, either
 * cell by cell in the engine's classes (native) or interpolated between neighbouring cells (smooth).
 *
 * Changing date, source, opacity or view only moves uniforms, so nothing is rebuilt while the map plays or is
 * dragged. With terrain on, this layer only cuts the country out of the terrain's textures: they hold what stays still,
 * and are not drawn again when the data moves. `surface` then draws the 3D ground of the country, once, in the map's
 * place: the data, and the textures over it. Without `surface` in the map the data goes into the terrain's textures.
 */
export class ClimateLayer implements maplibregl.CustomLayerInterface {
  readonly id: string;
  readonly type = 'custom' as const;
  readonly renderingMode = '2d' as const;
  terrainTileRevision = 0;

  /** The data on the 3D ground, as a layer of its own. To be added right over all that lies on the ground, with terrain on. */
  readonly surface: maplibregl.CustomLayerInterface;

  private map: maplibregl.Map | null = null;
  private gpu: ClimateGpu | null = null;
  private broken = false;
  private frame = 0;
  /** the surface is in the map and draws the data: the terrain's textures leave the country to it */
  private live = false;
  /** the surface could not be drawn on this device: the terrain's textures hold the data from then on */
  private surfaceFailed = false;

  private readonly panes: Record<Pane, FieldTransition> = { left: new FieldTransition(), right: new FieldTransition() };
  private readonly opacity = new Eased(1);
  private readonly smooth = new Eased(1);
  /** the opening: share of the reveal disc's full radius, 1 once everything is shown */
  private readonly reveal = new Eased(1);
  private revealDisc: readonly [lon: number, lat: number, radius: number] = [0, 0, 0];
  private readonly dim: Map<string, Eased>;
  private divider: number | null = null;
  private bicubic = false;
  private hover: HoverCell | null = null;
  private colors: Record<keyof ClimateColors, Rgba>;
  /** from the land of one theme to that of the other */
  private landFrom: Rgba;
  private readonly landFade = new Eased(1);
  private readonly matrix = new Float32Array(16);
  private readonly shapes: ClimateShapes;

  constructor(private readonly options: Options) {
    this.id = options.id;
    this.dim = new Map([...options.departments.keys()].map((id) => [id, new Eased(0)]));
    this.colors = readColors(options.colors);
    this.landFrom = this.colors.land;
    this.shapes = { country: options.country, departments: options.departments, box: meshBox(options.country) };
    this.surface = {
      id: `${options.id}-surface`,
      type: 'custom',
      renderingMode: '3d',
      onAdd: () => this.setLive(!this.surfaceFailed),
      onRemove: () => this.setLive(false),
      // before the map draws its ground: it leaves out the country only when all is there to draw it here
      prerender: (gl) =>
        this.onSurface(gl, () => {
          this.resources(gl).prepareSurface();
          if (this.map?.terrain) claimGround(this.map.terrain);
        }),
      render: (gl, input) => {
        if (this.map?.terrain) releaseGround(this.map.terrain);
        this.onSurface(gl, () => this.drawSurface(gl, input));
      },
    };
  }

  // ---- what to show. Each call takes effect over `ms` (0: at once) and asks for the frames it needs.

  show(pane: Pane, view: FieldView | null, timing: TransitionTiming): void {
    this.panes[pane].show(view, performance.now(), timing);
    this.refresh();
  }

  /** Position of the compare divider, 0–1 of the map's width; null when one pane fills the map. */
  setDivider(x: number | null): void {
    if (x === this.divider) return;
    this.divider = x;
    this.refresh();
  }

  /**
   * The published data changed (another year of the same grid): the textures built from the old data are dropped
   * and the new data is uploaded on the next frame. Nothing else of the layer changes.
   */
  setFieldSource(field: (id: string) => FieldData | null): void {
    this.options.field = field;
    this.gpu?.forgetFields();
    this.refresh();
  }

  setOpacity(value: number, ms: number): void {
    this.opacity.set(value, performance.now(), ms);
    this.refresh();
  }

  /** The opening: the field appears from `center` outwards over `ms`, until a disc of `radius` degrees shows it all. */
  bloom(center: readonly [number, number], radius: number, ms: number): void {
    const now = performance.now();
    this.revealDisc = [center[0], center[1], radius];
    this.reveal.set(0, now, 0);
    this.reveal.set(1, now, ms);
    this.refresh();
  }

  /** End the opening's bloom at once: the whole field shown. */
  endBloom(): void {
    this.reveal.finish();
    this.refresh();
  }

  setSmooth(on: boolean, ms: number): void {
    this.smooth.set(on ? 1 : 0, performance.now(), ms);
    this.refresh();
  }

  setBicubic(on: boolean): void {
    if (on === this.bicubic) return;
    this.bicubic = on;
    this.refresh();
  }

  /** Veil every department not in `ids` by `strength` (0–1); null lifts the veil. The data under it stays readable. */
  setFocus(ids: readonly string[] | null, strength: number, ms: number): void {
    const now = performance.now();
    for (const [id, dim] of this.dim) dim.set(ids && !ids.includes(id) ? strength : 0, now, ms);
    this.refresh();
  }

  /** Outline the cell under the pointer. Only the flat map draws it. */
  setHover(cell: HoverCell | null): void {
    const h = this.hover;
    if (cell === h || (cell && h && cell.pane === h.pane && cell.field === h.field && cell.cell === h.cell)) return;
    this.hover = cell;
    if (!this.map?.getTerrain()) this.refresh();
  }

  /** The colours of another theme. The land takes `ms` to get there, like the rest of the map around the data. */
  setColors(colors: ClimateColors, ms: number): void {
    const now = performance.now();
    this.landFrom = this.landNow();
    this.colors = readColors(colors);
    this.landFade.set(0, now, 0);
    this.landFade.set(1, now, ms);
    this.refresh();
  }

  private landNow(): Rgba {
    return mixColor(this.landFrom, this.colors.land, this.landFade.value);
  }

  // ---- frame clock

  private refresh(): void {
    if (!this.frame && this.map && !this.broken) this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (): void => {
    this.frame = 0;
    if (!this.map) return;
    // the same clock as the setters: a frame's own timestamp can be earlier than the event that started the motion
    const now = performance.now();
    let moving = false;
    for (const part of [this.panes.left, this.panes.right, this.opacity, this.smooth, this.reveal, this.landFade, ...this.dim.values()]) {
      moving = part.update(now) || moving;
    }
    if (!this.live) this.terrainTileRevision++;
    this.map.triggerRepaint();
    if (moving) this.refresh();
  };

  /** The terrain's textures change once, between holding the data and leaving the country to the live surface. */
  private setLive(live: boolean): void {
    if (live === this.live) return;
    this.live = live;
    this.terrainTileRevision++;
    this.map?.triggerRepaint();
  }

  // ---- MapLibre custom layer

  onAdd(map: maplibregl.Map): void {
    this.map = map;
    map.on('webglcontextlost', this.forget);
    this.refresh();
  }

  onRemove(map: maplibregl.Map): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    map.off('webglcontextlost', this.forget);
    this.gpu?.dispose();
    this.gpu = null;
    this.map = null;
  }

  /**
   * The map says that its context is lost, also when it only starts its workers anew. In that case it drops its custom
   * layers without a call to `onRemove`: what was made is still there to be freed, and there is no surface until it is
   * added again. When the browser did take the context, `onRemove` has come before this.
   */
  private readonly forget = (): void => {
    this.gpu?.dispose();
    this.gpu = null;
    this.setLive(false);
  };

  render(gl: WebGL2RenderingContext, input: maplibregl.CustomRenderMethodInput): void {
    const m = input.defaultProjectionData.mainMatrix;
    for (let i = 0; i < 16; i++) this.matrix[i] = m[i] ?? 0;
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const dpr = this.map?.getPixelRatio() ?? 1;
    this.draw(gl, { matrix: this.matrix, dpr, anchor: hatchPhase(m, this.options.country, width, height, HATCH_PERIOD * dpr), width, height, flat: true });
  }

  renderToTerrainTile(gl: WebGL2RenderingContext, input: maplibregl.CustomTerrainRenderInput): void {
    const matrix = tileMatrix(input.tileID.canonical);
    if (this.live) {
      this.guard(gl, () => {
        const g = this.resources(gl);
        g.bind();
        g.cutOut(matrix);
        gl.bindVertexArray(null);
      });
      return;
    }
    this.draw(gl, { matrix, dpr: 2, anchor: 0, width: input.width, height: input.height, flat: false });
  }

  private draw(gl: WebGL2RenderingContext, target: Target): void {
    this.guard(gl, () => {
      const g = this.resources(gl);
      const look = this.look();
      g.bind();
      if (this.divider === null || !target.flat) {
        g.drawPane(this.paneState('left', target.flat), look, target);
      } else {
        const x = Math.round(this.divider * target.width);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, x, target.height);
        g.drawPane(this.paneState('left', true), look, target);
        gl.scissor(x, 0, target.width - x, target.height);
        g.drawPane(this.paneState('right', true), look, target);
        gl.disable(gl.SCISSOR_TEST);
      }
      g.drawVeil(look, target);
      gl.bindVertexArray(null);
    });
  }

  private drawSurface(gl: WebGL2RenderingContext, input: maplibregl.CustomRenderMethodInput): void {
    const frame = this.map && groundFrame(this.map, input, null);
    if (frame) this.resources(gl).drawSurface(frame, this.paneState('left', false), this.look(), this.map?.getPixelRatio() ?? 1);
  }

  /** Run a drawing; what cannot be drawn ends the layer, once, and says why. */
  private guard(gl: WebGL2RenderingContext, drawing: () => void): void {
    if (this.broken) return;
    try {
      drawing();
    } catch (e) {
      if (gl.isContextLost()) return; // nothing wrong with the drawing: it is done again on the next context
      this.broken = true;
      gl.disable(gl.SCISSOR_TEST);
      gl.bindVertexArray(null);
      this.options.onError(e instanceof Error ? e : new Error(String(e)));
    }
  }

  /** Run a drawing of the live surface; where it cannot be done, the data goes back into the terrain's textures. */
  private onSurface(gl: WebGL2RenderingContext, drawing: () => void): void {
    if (!this.live || this.broken) return;
    try {
      drawing();
    } catch (e) {
      if (gl.isContextLost()) return;
      console.warn('The data cannot be drawn straight onto the 3D ground here; it goes into the terrain textures instead.', e);
      this.surfaceFailed = true;
      this.setLive(false);
    }
  }

  private resources(gl: WebGL2RenderingContext): ClimateGpu {
    return (this.gpu ??= new ClimateGpu(gl, this.shapes, this.options.ramp));
  }

  /** What a side shows now; null when there is nothing to draw. */
  private paneState(pane: Pane, hover: boolean): PaneState | null {
    const state = this.panes[pane].state();
    const alpha = state.presence * this.opacity.value;
    const field = state.field === null || alpha <= 0 ? null : this.options.field(state.field);
    return field && { field, slots: state.slots, alpha, hover: hover ? this.hoverTexel(pane, field) : null };
  }

  private look(): Look {
    const [lon, lat, radius] = this.revealDisc;
    return {
      smooth: this.smooth.value,
      bicubic: this.bicubic,
      reveal: [lon, lat, this.reveal.value >= 1 ? -1 : this.reveal.value * radius],
      colors: { ...this.colors, land: this.landNow() },
      dim: new Map([...this.dim].map(([id, dim]) => [id, dim.value])),
    };
  }

  private hoverTexel(pane: Pane, { id, grid }: FieldData): readonly [number, number] | null {
    const h = this.hover;
    const texel = h && h.pane === pane && h.field === id ? grid.cellToTexel[h.cell] : undefined;
    return texel === undefined ? null : [texel % grid.nx, Math.floor(texel / grid.nx)];
  }
}

function readColors(c: ClimateColors): Record<keyof ClimateColors, Rgba> {
  return {
    land: parseColor(c.land),
    noData: parseColor(c.noData),
    noDataLine: parseColor(c.noDataLine),
    cellLine: parseColor(c.cellLine),
    hoverCell: parseColor(c.hoverCell),
    hoverCellRing: parseColor(c.hoverCellRing),
    mask: parseColor(c.mask),
  };
}

/** Where the hatch pattern starts, so that it travels with the ground instead of sliding over it. */
function hatchPhase(m: ArrayLike<number>, country: Mesh, width: number, height: number, period: number): number {
  const x = country.positions[0] ?? 0;
  const y = country.positions[1] ?? 0;
  const at = (row: number) => (m[row] ?? 0) * x + (m[row + 4] ?? 0) * y + (m[row + 12] ?? 0);
  const w = at(3) || 1;
  const px = (at(0) / w / 2 + 0.5) * width + (at(1) / w / 2 + 0.5) * height;
  return ((px % period) + period) % period;
}
