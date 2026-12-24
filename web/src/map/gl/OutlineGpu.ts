import { lookupScale, nearestPieces, PIECE_FLOATS, type BorderPieces, type NearestMap } from './borders';
import { TILE_PIXELS } from '../geometry';
import { premultiplied, type Rgba } from './color';
import { createProgram, createTable, type Program } from './gpu';
import { GROUND_VERTEX, GroundPainter, type GroundFrame } from './ground';

/** Where a line is drawn: the flat map, through its matrix from mercator to the screen, or the 3D ground. */
export type OutlineTarget = { matrix: ArrayLike<number> } | { ground: GroundFrame };

/** A line along borders. Widths are in map pixels, so on the 3D ground it narrows with the distance, as if painted. */
export interface Stroke {
  color: Rgba;
  width: number;
  /** a wider, softer band under the line */
  halo: { color: Rgba; width: number; blur: number } | null;
  /** share of every ring the line has covered, 0–1; the halo is always whole */
  progress: number;
}

const UNIT = { nearest: 0, pieces: 1 } as const;
const SAMPLERS = { u_nearest: UNIT.nearest, u_pieces: UNIT.pieces } as const;
/** Pieces of border in a row of their texture, two texels each. */
const PER_ROW = 512;
/** Borders whose textures are kept: the pointer often comes back to the departments it has just left. */
const KEEP = 8;

const FLAT_VERTEX = `#version 300 es
precision highp float;
uniform mat4 u_matrix; // from the borders' own corner to the screen
uniform vec4 u_quad;   // left, top, width and height, from that corner
out highp vec2 v_merc;
void main() {
  v_merc = u_quad.xy + u_quad.zw * vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = u_matrix * vec4(v_merc, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
in highp vec2 v_merc;         // from the borders' own corner
out vec4 o_color;
uniform usampler2D u_nearest; // the piece of border nearest to each place, from 1; 0 where none is near
uniform sampler2D u_pieces;   // per piece: its two ends; then how far along its ring they are
uniform vec3 u_at;            // left and top of u_nearest, and its texels per mercator unit
uniform float u_world;        // map pixels per mercator unit
uniform vec2 u_line;          // the line's half width and the halo's, in map pixels
uniform float u_blur;         // extra softness of the halo's edge
uniform float u_progress;
uniform vec4 u_lineColor;     // premultiplied, as the next one
uniform vec4 u_haloColor;

/** Share of a pixel covered by a line at distance d from its middle, for an edge that takes soft pixels to fade. */
float cover(float d, float halfWidth, float soft) {
  return clamp((halfWidth - d) / soft + 0.5, 0.0, 1.0) - clamp((-halfWidth - d) / soft + 0.5, 0.0, 1.0);
}

void main() {
  vec2 dx = dFdx(v_merc) * u_world;
  vec2 dy = dFdy(v_merc) * u_world;
  vec2 p = (v_merc - u_at.xy) * u_at.z - 0.5;
  ivec2 corner = ivec2(floor(p));
  ivec2 last = textureSize(u_nearest, 0) - 1;
  float d = 1e9;
  float along = 0.0;
  vec2 across = vec2(1.0, 0.0);
  uint seen = 0u;
  for (int i = 0; i < 4; i++) {
    ivec2 c = corner + ivec2(i & 1, i >> 1);
    if (c.x < 0 || c.y < 0 || c.x > last.x || c.y > last.y) continue;
    uint piece = texelFetch(u_nearest, c, 0).r;
    if (piece == 0u || piece == seen) continue;
    seen = piece;
    int k = int(piece) - 1;
    ivec2 at = ivec2((k % ${PER_ROW}) * 2, k / ${PER_ROW});
    vec4 ends = texelFetch(u_pieces, at, 0);
    vec2 side = ends.zw - ends.xy;
    vec2 from = v_merc - ends.xy;
    float t = clamp(dot(from, side) / dot(side, side), 0.0, 1.0);
    vec2 gap = (from - side * t) * u_world;
    float far = length(gap);
    if (far >= d) continue;
    d = far;
    across = far > 1e-3 ? gap / far : normalize(vec2(-side.y, side.x));
    vec2 ring = texelFetch(u_pieces, at + ivec2(1, 0), 0).xy;
    along = mix(ring.x, ring.y, t);
  }
  if (d > 1e8) discard;
  // one pixel of the screen, measured across the line: on ground seen at a slant it covers more of the map
  float pixel = max(length(vec2(dot(across, dx), dot(across, dy))), 1e-6);
  vec4 halo = u_haloColor * cover(d, u_line.y, pixel + u_blur);
  vec4 line = u_lineColor * (along <= u_progress ? cover(d, u_line.x, pixel) : 0.0);
  o_color = line + halo * (1.0 - line.a);
}`;

interface NearestTexture extends Pick<NearestMap, 'at' | 'width' | 'height'> {
  texture: WebGLTexture;
}

interface BorderTextures {
  pieces: WebGLTexture;
  /** the maps of nearest pieces made so far, by their scale: a flight goes through several, and often back again */
  nearest: Map<number, NearestTexture>;
}

/**
 * Draws lines along borders. Everything it makes belongs to one graphics context and goes with it. Both programs are
 * handed to the browser at the start: the first department pointed at must not wait for them.
 */
export class OutlineGpu {
  private readonly flat: Program;
  private readonly ground: Program;
  private readonly painter: GroundPainter;
  /** no vertex data: the flat quad's corners come from their number */
  private readonly quad: WebGLVertexArrayObject;
  private readonly borders = new Map<BorderPieces, BorderTextures>();

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.painter = new GroundPainter(gl);
    this.quad = gl.createVertexArray();
    this.flat = createProgram(gl, FLAT_VERTEX, FRAGMENT, SAMPLERS);
    this.ground = createProgram(gl, GROUND_VERTEX, FRAGMENT, SAMPLERS);
  }

  dispose(): void {
    this.flat.dispose();
    this.ground.dispose();
    this.painter.dispose();
    this.gl.deleteVertexArray(this.quad);
    for (const b of this.borders.values()) this.release(b);
    this.borders.clear();
  }

  draw(pieces: BorderPieces, stroke: Stroke, zoom: number, target: OutlineTarget): void {
    const { gl } = this;
    const textures = this.texturesOf(pieces);
    const nearest = this.nearestOf(pieces, textures, zoom);
    const u = 'ground' in target ? this.ground : this.flat;
    u.use();
    this.bind(UNIT.nearest, nearest.texture);
    this.bind(UNIT.pieces, textures.pieces);
    gl.uniform3f(u.at('u_at'), ...nearest.at);
    gl.uniform1f(u.at('u_world'), TILE_PIXELS * 2 ** zoom);
    this.setStroke(u, stroke);
    gl.depthMask(false);
    if ('ground' in target) {
      // at the depth of the ground itself: a hair closer, so that it always lands on it
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1, -1);
      this.painter.draw(target.ground, u, [pieces.box[0], pieces.box[1]]);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    } else {
      this.drawQuad(u, pieces, nearest, target.matrix);
    }
    gl.depthMask(true);
  }

  private drawQuad(u: Program, { box }: BorderPieces, { at, width, height }: NearestTexture, matrix: ArrayLike<number>): void {
    const { gl } = this;
    gl.uniformMatrix4fv(u.at('u_matrix'), false, movedTo(matrix, box[0], box[1]));
    gl.uniform4f(u.at('u_quad'), at[0], at[1], width / at[2], height / at[2]);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
  }

  private setStroke(u: Program, { color, width, halo, progress }: Stroke): void {
    const { gl } = this;
    gl.uniform4fv(u.at('u_lineColor'), premultiplied(color));
    gl.uniform4fv(u.at('u_haloColor'), halo ? premultiplied(halo.color) : [0, 0, 0, 0]);
    // the blur eats into the halo from its edge, as in MapLibre's own lines
    gl.uniform2f(u.at('u_line'), width / 2, halo ? (halo.width - halo.blur) / 2 : 0);
    gl.uniform1f(u.at('u_blur'), halo?.blur ?? 0);
    gl.uniform1f(u.at('u_progress'), progress);
  }

  private bind(unit: number, texture: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
  }

  /** The borders as textures. */
  private texturesOf(pieces: BorderPieces): BorderTextures {
    const textures = this.borders.get(pieces) ?? { pieces: this.pieceTable(pieces), nearest: new Map() };
    this.borders.delete(pieces);
    this.borders.set(pieces, textures); // as the last one used
    for (const [oldest, b] of this.borders) {
      if (this.borders.size <= KEEP) break;
      this.release(b);
      this.borders.delete(oldest);
    }
    return textures;
  }

  /** The map of nearest pieces for this zoom: another one when the camera comes much closer or leaves. */
  private nearestOf(pieces: BorderPieces, { nearest }: BorderTextures, zoom: number): NearestTexture {
    const scale = lookupScale(pieces.box, zoom);
    const known = nearest.get(scale) ?? this.nearestTable(pieces, scale);
    nearest.set(scale, known);
    return known;
  }

  private pieceTable({ data, count }: BorderPieces): WebGLTexture {
    const { gl } = this;
    const rows = Math.ceil(count / PER_ROW);
    const full = new Float32Array(rows * PER_ROW * PIECE_FLOATS);
    full.set(data);
    return createTable(gl, gl.RGBA32F, 2 * PER_ROW, rows, gl.RGBA, gl.FLOAT, full);
  }

  private nearestTable(pieces: BorderPieces, scale: number): NearestTexture {
    const { gl } = this;
    const { at, width, height, data } = nearestPieces(pieces, scale);
    return { texture: createTable(gl, gl.R16UI, width, height, gl.RED_INTEGER, gl.UNSIGNED_SHORT, data), at, width, height };
  }

  private release({ pieces, nearest }: BorderTextures): void {
    this.gl.deleteTexture(pieces);
    for (const { texture } of nearest.values()) this.gl.deleteTexture(texture);
  }
}

/** The map's matrix for positions counted from (x, y): worked out here in 64 bits, so that they stay exact up close. */
function movedTo(m: ArrayLike<number>, x: number, y: number): Float32Array {
  const out = Float32Array.from(m);
  for (let i = 0; i < 4; i++) out[12 + i] = m[i]! * x + m[4 + i]! * y + m[12 + i]!;
  return out;
}
