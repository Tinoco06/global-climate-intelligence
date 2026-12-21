import type * as maplibregl from 'maplibre-gl';
import type { FieldData } from '../fields';
import { colorStrip, parseColor, type Rgba } from './color';
import { createMeshes, createProgram, createStrip, uploadField, type FieldTextures, type MeshRange, type MeshSet, type Program } from './gpu';
import type { Mesh } from './mesh';
import { FLAT_FRAGMENT, FRAGMENT, HATCH_PERIOD, MAX_SLOTS, VERTEX } from './shaders';
import { Eased, FieldTransition, type FieldView, type TransitionTiming } from './transition';

export type Pane = 'left' | 'right';

/** Map colours the layer needs; the data's own colours always come from the field. */
export interface ClimateColors {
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
  ramp: { lut: Uint8Array; domain: readonly [number, number] };
  colors: ClimateColors;
  /** the layer cannot draw on this device; called once */
  onError: (e: Error) => void;
}

/** Everything that lives on the GPU. Dropped as a whole when the context is lost and rebuilt on the next frame. */
interface Gpu {
  climate: Program;
  flat: Program;
  meshes: MeshSet;
  country: MeshRange;
  departments: Map<string, MeshRange>;
  ramp: WebGLTexture;
  fields: Map<string, FieldTextures>;
}

/** One target to draw into: the screen, or one square of terrain. */
interface Target {
  matrix: Float32Array;
  dpr: number;
  anchor: number;
  width: number;
  height: number;
  flat: boolean;
}

const UNIT = { values: 0, classes: 1, ramp: 2, palette: 3 } as const;
const premultiplied = ([r, g, b, a]: Rgba, k: number): [number, number, number, number] => [r * a * k, g * a * k, b * a * k, a * k];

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
 * dragged. With terrain on, the same drawing goes into the terrain's tiles.
 */
export class ClimateLayer implements maplibregl.CustomLayerInterface {
  readonly id: string;
  readonly type = 'custom' as const;
  readonly renderingMode = '2d' as const;
  terrainTileRevision = 0;

  private map: maplibregl.Map | null = null;
  private gpu: Gpu | null = null;
  private broken = false;
  private frame = 0;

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
  private readonly matrix = new Float32Array(16);

  constructor(private readonly options: Options) {
    this.id = options.id;
    this.dim = new Map([...options.departments.keys()].map((id) => [id, new Eased(0)]));
    this.colors = readColors(options.colors);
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
    const g = this.gpu;
    if (g) {
      for (const f of g.fields.values()) f.dispose();
      g.fields.clear();
    }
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

  /** Outline the cell under the pointer. Not drawn on terrain, where it would redraw every tile. */
  setHover(cell: HoverCell | null): void {
    const h = this.hover;
    if (cell === h || (cell && h && cell.pane === h.pane && cell.field === h.field && cell.cell === h.cell)) return;
    this.hover = cell;
    if (!this.map?.getTerrain()) this.refresh();
  }

  setColors(colors: ClimateColors): void {
    this.colors = readColors(colors);
    this.refresh();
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
    for (const part of [this.panes.left, this.panes.right, this.opacity, this.smooth, this.reveal, ...this.dim.values()]) {
      moving = part.update(now) || moving;
    }
    this.terrainTileRevision++;
    this.map.triggerRepaint();
    if (moving) this.refresh();
  };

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
    const g = this.gpu;
    if (g) {
      g.climate.dispose();
      g.flat.dispose();
      g.meshes.dispose();
      for (const f of g.fields.values()) f.dispose();
    }
    this.gpu = null;
    this.map = null;
  }

  /** The browser took the context: its handles are gone and must not be used or freed. */
  private readonly forget = (): void => {
    this.gpu = null;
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
    this.draw(gl, { matrix: tileMatrix(input.tileID.canonical), dpr: 2, anchor: 0, width: input.width, height: input.height, flat: false });
  }

  private draw(gl: WebGL2RenderingContext, target: Target): void {
    if (this.broken) return;
    try {
      const g = (this.gpu ??= this.build(gl));
      g.meshes.bind();
      if (this.divider === null || !target.flat) {
        this.drawPane(gl, g, 'left', target);
      } else {
        const x = Math.round(this.divider * target.width);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, x, target.height);
        this.drawPane(gl, g, 'left', target);
        gl.scissor(x, 0, target.width - x, target.height);
        this.drawPane(gl, g, 'right', target);
        gl.disable(gl.SCISSOR_TEST);
      }
      this.drawVeil(gl, g, target);
      gl.bindVertexArray(null);
    } catch (e) {
      this.broken = true;
      gl.disable(gl.SCISSOR_TEST);
      gl.bindVertexArray(null);
      this.options.onError(e instanceof Error ? e : new Error(String(e)));
    }
  }

  private build(gl: WebGL2RenderingContext): Gpu {
    const climate = createProgram(gl, VERTEX, FRAGMENT);
    const flat = createProgram(gl, VERTEX, FLAT_FRAGMENT);
    const ids = [...this.options.departments.keys()];
    const meshes = createMeshes(gl, [this.options.country, ...this.options.departments.values()]);
    climate.use();
    gl.uniform1i(climate.at('u_values'), UNIT.values);
    gl.uniform1i(climate.at('u_classes'), UNIT.classes);
    gl.uniform1i(climate.at('u_ramp'), UNIT.ramp);
    gl.uniform1i(climate.at('u_palette'), UNIT.palette);
    return {
      climate,
      flat,
      meshes,
      country: meshes.ranges[0]!,
      departments: new Map(ids.map((id, i) => [id, meshes.ranges[i + 1]!])),
      ramp: createStrip(gl, this.options.ramp.lut, true),
      fields: new Map(),
    };
  }

  private textures(gl: WebGL2RenderingContext, g: Gpu, field: FieldData): FieldTextures {
    let t = g.fields.get(field.id);
    if (!t) {
      t = uploadField(gl, field, colorStrip(field.colors));
      g.fields.set(field.id, t);
    }
    return t;
  }

  private drawPane(gl: WebGL2RenderingContext, g: Gpu, pane: Pane, target: Target): void {
    const state = this.panes[pane].state();
    const alpha = state.presence * this.opacity.value;
    const field = state.field === null || alpha <= 0 ? null : this.options.field(state.field);
    if (!field) return;
    const textures = this.textures(gl, g, field);
    const bind = (unit: number, kind: number, texture: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(kind, texture);
    };
    bind(UNIT.values, gl.TEXTURE_2D_ARRAY, textures.values);
    bind(UNIT.classes, gl.TEXTURE_2D_ARRAY, textures.classes);
    bind(UNIT.ramp, gl.TEXTURE_2D, g.ramp);
    bind(UNIT.palette, gl.TEXTURE_2D, textures.palette);

    const u = g.climate;
    u.use();
    const layers = new Int32Array(MAX_SLOTS);
    const weights = new Float32Array(MAX_SLOTS);
    state.slots.forEach((s, i) => {
      layers[i] = s.layer;
      weights[i] = s.weight;
    });
    gl.uniformMatrix4fv(u.at('u_matrix'), false, target.matrix);
    gl.uniform1iv(u.at('u_layers'), layers);
    gl.uniform1fv(u.at('u_weights'), weights);
    gl.uniform1f(u.at('u_alpha'), alpha);
    const [revealLon, revealLat, revealRadius] = this.revealDisc;
    gl.uniform3f(u.at('u_reveal'), revealLon, revealLat, this.reveal.value >= 1 ? -1 : this.reveal.value * revealRadius);
    gl.uniform1f(u.at('u_dpr'), target.dpr);
    gl.uniform1f(u.at('u_anchor'), target.anchor);
    this.setFieldUniforms(gl, u, field, target.flat ? this.hoverTexel(pane, field) : null);
    gl.drawElements(gl.TRIANGLES, g.country.count, gl.UNSIGNED_INT, g.country.offset);
  }

  private setFieldUniforms(gl: WebGL2RenderingContext, u: Program, field: FieldData, hover: readonly [number, number] | null): void {
    const { grid } = field;
    const { domain } = this.options.ramp;
    const color = (name: string, c: Rgba) => gl.uniform4f(u.at(name), c[0], c[1], c[2], c[3]);
    gl.uniform4f(u.at('u_grid'), grid.lon0, grid.lat0, grid.res, 0);
    gl.uniform2i(u.at('u_size'), grid.nx, grid.ny);
    gl.uniform2f(u.at('u_domain'), domain[0], domain[1]);
    gl.uniform1f(u.at('u_smooth'), this.smooth.value);
    gl.uniform1i(u.at('u_bicubic'), this.bicubic ? 1 : 0);
    gl.uniform1i(u.at('u_hasValues'), field.values ? 1 : 0);
    gl.uniform2i(u.at('u_hover'), hover ? hover[0] : -1, hover ? hover[1] : -1);
    color('u_gapFill', this.colors.noData);
    color('u_gapLine', this.colors.noDataLine);
    color('u_cellLine', this.colors.cellLine);
    color('u_hoverLine', this.colors.hoverCell);
    color('u_hoverRing', this.colors.hoverCellRing);
  }

  private hoverTexel(pane: Pane, { id, grid }: FieldData): readonly [number, number] | null {
    const h = this.hover;
    const texel = h && h.pane === pane && h.field === id ? grid.cellToTexel[h.cell] : undefined;
    return texel === undefined ? null : [texel % grid.nx, Math.floor(texel / grid.nx)];
  }

  private drawVeil(gl: WebGL2RenderingContext, g: Gpu, target: Target): void {
    let ready = false;
    for (const [id, dim] of this.dim) {
      const range = g.departments.get(id);
      if (!range || dim.value <= 0) continue;
      if (!ready) {
        ready = true;
        g.flat.use();
        gl.uniformMatrix4fv(g.flat.at('u_matrix'), false, target.matrix);
      }
      gl.uniform4fv(g.flat.at('u_color'), premultiplied(this.colors.mask, dim.value));
      gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_INT, range.offset);
    }
  }
}

function readColors(c: ClimateColors): Record<keyof ClimateColors, Rgba> {
  return {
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
