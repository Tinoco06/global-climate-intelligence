import type { FieldData } from '../fields';
import type { ClimateColors, Look, PaneState, Target } from './ClimateLayer';
import { colorStrip, type Rgba } from './color';
import { drawDepartmentMap, type DepartmentMap } from './departments';
import { createMeshes, createProgram, createStrip, emptyField, uploadField, type FieldTextures, type MeshRange, type MeshSet, type Program } from './gpu';
import { GROUND_VERTEX, GroundPainter, type GroundFrame } from './ground';
import type { Mesh } from './mesh';
import { FLAT_FRAGMENT, FRAGMENT, MAX_SLOTS, surfaceFragment, VERTEX } from './shaders';
import type { MercatorBox } from './surface';

const UNIT = { values: 0, classes: 1, ramp: 2, palette: 3, departments: 4 } as const;
const premultiplied = ([r, g, b, a]: Rgba, k: number): [number, number, number, number] => [r * a * k, g * a * k, b * a * k, a * k];

export interface ClimateShapes {
  country: Mesh;
  departments: ReadonlyMap<string, Mesh>;
  /** the box around the country */
  box: MercatorBox;
}

export interface Ramp {
  lut: Uint8Array;
  domain: readonly [number, number];
}

/** What the live surface needs besides what the flat map uses. */
interface Surface {
  program: Program;
  painter: GroundPainter;
  departments: DepartmentMap;
  /** stands in for the data while there is none to show */
  empty: FieldTextures;
}

/**
 * Everything of the climate layer that lives on the GPU, and the drawing itself. Dropped as a whole when the context
 * is lost and built again on the next frame; programs are made the first time they draw.
 */
export class ClimateGpu {
  private readonly meshes: MeshSet;
  private readonly country: MeshRange;
  private readonly departments: ReadonlyMap<string, MeshRange>;
  private readonly rampTexture: WebGLTexture;
  private readonly fields = new Map<string, FieldTextures>();
  private data: Program | null = null;
  private flat: Program | null = null;
  private surface: Surface | null = null;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly shapes: ClimateShapes,
    private readonly ramp: Ramp,
  ) {
    const ids = [...shapes.departments.keys()];
    this.meshes = createMeshes(gl, [shapes.country, ...shapes.departments.values()]);
    this.country = this.meshes.ranges[0]!;
    this.departments = new Map(ids.map((id, i) => [id, this.meshes.ranges[i + 1]!]));
    this.rampTexture = createStrip(gl, ramp.lut, true);
  }

  dispose(): void {
    this.data?.dispose();
    this.flat?.dispose();
    this.disposeSurface();
    this.meshes.dispose();
    this.gl.deleteTexture(this.rampTexture);
    this.forgetFields();
  }

  /** The published data changed: its textures are uploaded again the next time they are drawn. */
  forgetFields(): void {
    for (const f of this.fields.values()) f.dispose();
    this.fields.clear();
  }

  // ---- the flat map, and the terrain's textures where there is no live surface

  /** Bind the country's shape: before any of the drawing below. */
  bind(): void {
    this.meshes.bind();
  }

  drawPane(pane: PaneState | null, look: Look, target: Target): void {
    if (!pane) return;
    const { gl } = this;
    const u = (this.data ??= this.dataProgram(VERTEX, FRAGMENT));
    u.use();
    gl.uniformMatrix4fv(u.at('u_matrix'), false, target.matrix);
    gl.uniform1f(u.at('u_anchor'), target.anchor);
    this.setData(u, pane, look, target.dpr);
    gl.drawElements(gl.TRIANGLES, this.country.count, gl.UNSIGNED_INT, this.country.offset);
  }

  /** The veil over the departments out of focus. */
  drawVeil(look: Look, target: Target): void {
    const { gl } = this;
    const veiled = [...look.dim].filter(([, k]) => k > 0);
    if (!veiled.length) return;
    const u = this.flatProgram();
    u.use();
    gl.uniformMatrix4fv(u.at('u_matrix'), false, target.matrix);
    for (const [id, k] of veiled) {
      const range = this.departments.get(id);
      if (!range) continue;
      gl.uniform4fv(u.at('u_color'), premultiplied(look.colors.mask, k));
      gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_INT, range.offset);
    }
  }

  // ---- the 3D ground

  /** Cut the country out of a terrain texture: the live surface under it shows through. */
  cutOut(matrix: Float32Array): void {
    const { gl } = this;
    const u = this.flatProgram();
    u.use();
    gl.disable(gl.BLEND);
    gl.uniformMatrix4fv(u.at('u_matrix'), false, matrix);
    gl.uniform4f(u.at('u_color'), 0, 0, 0, 0);
    gl.drawElements(gl.TRIANGLES, this.country.count, gl.UNSIGNED_INT, this.country.offset);
    gl.enable(gl.BLEND);
  }

  /** Make what the live surface needs, outside the map's own drawing: it uses a framebuffer of its own. */
  prepareSurface(): void {
    if (this.surface) return;
    const { gl } = this;
    this.surface = {
      program: this.dataProgram(GROUND_VERTEX, surfaceFragment(this.departments.size)),
      painter: new GroundPainter(gl),
      departments: drawDepartmentMap(gl, this.flatProgram(), this.meshes, [...this.departments.values()], this.shapes.box),
      empty: emptyField(gl),
    };
  }

  /** The country on the 3D ground: its land, the data and the veil, in one pass over the terrain. */
  drawSurface(frame: GroundFrame, pane: PaneState | null, look: Look, dpr: number): void {
    const { gl, surface } = this;
    if (!surface) return;
    const u = surface.program;
    u.use();
    this.setData(u, pane, look, dpr);
    const { land, mask } = look.colors;
    gl.uniform3f(u.at('u_land'), land[0], land[1], land[2]);
    gl.uniform4f(u.at('u_veil'), mask[0], mask[1], mask[2], mask[3]);
    gl.uniform1fv(u.at('u_dim'), [0, ...[...this.departments.keys()].map((id) => look.dim.get(id) ?? 0)]);
    gl.uniform1i(u.at('u_departments'), UNIT.departments);
    gl.uniform4fv(u.at('u_departmentsAt'), surface.departments.at);
    this.bindTexture(UNIT.departments, gl.TEXTURE_2D, surface.departments.texture);
    // drawn before the map's own terrain, a hair further away: the terrain, at the same depth, always lands on it
    gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 1);
    surface.painter.draw(frame, u);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.enable(gl.BLEND);
  }

  private disposeSurface(): void {
    const s = this.surface;
    if (!s) return;
    s.program.dispose();
    s.painter.dispose();
    s.empty.dispose();
    this.gl.deleteTexture(s.departments.texture);
    this.surface = null;
  }

  // ---- shared

  private flatProgram(): Program {
    return (this.flat ??= createProgram(this.gl, VERTEX, FLAT_FRAGMENT));
  }

  private dataProgram(vertex: string, fragment: string): Program {
    const { gl } = this;
    const u = createProgram(gl, vertex, fragment);
    u.use();
    gl.uniform1i(u.at('u_values'), UNIT.values);
    gl.uniform1i(u.at('u_classes'), UNIT.classes);
    gl.uniform1i(u.at('u_ramp'), UNIT.ramp);
    gl.uniform1i(u.at('u_palette'), UNIT.palette);
    return u;
  }

  private bindTexture(unit: number, kind: number, texture: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(kind, texture);
  }

  private textures(field: FieldData): FieldTextures {
    let t = this.fields.get(field.id);
    if (!t) {
      t = uploadField(this.gl, field, colorStrip(field.colors));
      this.fields.set(field.id, t);
    }
    return t;
  }

  /** The data of one pane and how it looks, as the uniforms shared by every surface; no pane draws nothing. */
  private setData(u: Program, pane: PaneState | null, look: Look, dpr: number): void {
    const { gl } = this;
    const textures = pane ? this.textures(pane.field) : this.surface?.empty;
    if (textures) {
      this.bindTexture(UNIT.values, gl.TEXTURE_2D_ARRAY, textures.values);
      this.bindTexture(UNIT.classes, gl.TEXTURE_2D_ARRAY, textures.classes);
      this.bindTexture(UNIT.palette, gl.TEXTURE_2D, textures.palette);
    }
    this.bindTexture(UNIT.ramp, gl.TEXTURE_2D, this.rampTexture);
    const layers = new Int32Array(MAX_SLOTS);
    const weights = new Float32Array(MAX_SLOTS);
    pane?.slots.forEach((s, i) => {
      layers[i] = s.layer;
      weights[i] = s.weight;
    });
    gl.uniform1iv(u.at('u_layers'), layers);
    gl.uniform1fv(u.at('u_weights'), weights);
    gl.uniform1f(u.at('u_alpha'), pane?.alpha ?? 0);
    gl.uniform3f(u.at('u_reveal'), ...look.reveal);
    gl.uniform1f(u.at('u_dpr'), dpr);
    gl.uniform1f(u.at('u_smooth'), look.smooth);
    gl.uniform1i(u.at('u_bicubic'), look.bicubic ? 1 : 0);
    gl.uniform2f(u.at('u_domain'), this.ramp.domain[0], this.ramp.domain[1]);
    this.setGrid(u, pane);
    this.setColors(u, look.colors);
  }

  private setGrid(u: Program, pane: PaneState | null): void {
    const { gl } = this;
    const grid = pane?.field.grid;
    const hover = pane?.hover;
    gl.uniform4f(u.at('u_grid'), grid?.lon0 ?? 0, grid?.lat0 ?? 0, grid?.res ?? 1, 0);
    gl.uniform2i(u.at('u_size'), grid?.nx ?? 1, grid?.ny ?? 1);
    gl.uniform1i(u.at('u_hasValues'), pane?.field.values ? 1 : 0);
    gl.uniform2i(u.at('u_hover'), hover ? hover[0] : -1, hover ? hover[1] : -1);
  }

  private setColors(u: Program, colors: Record<keyof ClimateColors, Rgba>): void {
    const set = (name: string, [r, g, b, a]: Rgba) => this.gl.uniform4f(u.at(name), r, g, b, a);
    set('u_gapFill', colors.noData);
    set('u_gapLine', colors.noDataLine);
    set('u_cellLine', colors.cellLine);
    set('u_hoverLine', colors.hoverCell);
    set('u_hoverRing', colors.hoverCellRing);
  }
}
