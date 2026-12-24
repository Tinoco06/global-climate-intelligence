import type * as maplibregl from 'maplibre-gl';
import type { Ring } from '../geometry';
import { parseColor, type Rgba } from './color';
import { createProgram, type Program } from './gpu';
import { eyeOf, WALL_STRIDE, wallGeometry, wallRings, type GroundSampler, type MercatorRing } from './walls';

/**
 * The sides of the 3D view's scale model of Honduras (ADR-0023): smooth walls along the border, from the table up to
 * the ground plus the model's base, lit by the relief's sun. MapLibre's terrain mesh can only step down at the border
 * in a jagged staircase; the walls stand in front of that step and hide it. They show no data.
 */

/** The scale model the walls belong to: the terrain's exaggeration and the base under the ground, in metres. */
export interface ModelShape {
  exaggeration: number;
  plinth: number;
}

export interface WallColors {
  /** the sides in full light */
  wall: string;
  /** the sides where they meet the table */
  foot: string;
  /** the fine line where the sides meet the ground */
  rim: string;
}

/** The relief's sun: from the north-west (azimuth 315°), 40° above the horizon; x east, y north, z up. */
const SUN = sunVector(315, 40);
/** Light the sides get from the sky alone, and from the sun at most. */
const AMBIENT = 0.42;
const DIRECT = 0.8;
/**
 * The base is drawn in layers this many metres thick (before the exaggeration), like the boards of a built model. They
 * show only where each layer is several pixels tall: from a department's view inwards.
 */
const STRATUM = 500;
/**
 * Longest stretch of a wall between two points where it takes the ground's elevation, in mercator units: one pixel of
 * that elevation (SIDE_ZOOM in blockDem.ts), about 600 m. Points of the border lie up to 25 km apart; along a straight
 * edge between them, the ground would stick out above the walls.
 */
const STRETCH = 1 / 2 ** 16;
/** Metres in mercator units at the equator: 2π times MapLibre's earth radius. */
const CIRCUMFERENCE = 2 * Math.PI * 6371008.8;

function sunVector(azimuth: number, altitude: number): [number, number, number] {
  const [a, h] = [(azimuth * Math.PI) / 180, (altitude * Math.PI) / 180];
  return [Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)];
}

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_normal;
layout(location = 2) in float a_top;
layout(location = 3) in float a_metres;
uniform mat4 u_matrix;
uniform vec3 u_eye;
uniform vec2 u_lift;
uniform float u_flare;
uniform float u_bias;
out float v_up;
out float v_metres;
out vec2 v_normal;
out float v_facing;
const float PI = 3.141592653589793;
void main() {
  // the top edge: the ground plus the base, exaggerated as the terrain is (u_lift: base and exaggeration together)
  float metres = (a_metres + u_lift.x) * u_lift.y;
  float perMetre = cosh(PI * (1.0 - 2.0 * a_pos.y)) / ${CIRCUMFERENCE.toFixed(4)};
  // the foot spreads out a little, over the bottom of the step
  vec3 p = vec3(a_pos + a_normal * u_flare * (1.0 - a_top), metres * perMetre * a_top);
  // drawn closer along the line of sight: where it was on screen, but in front of the step
  p += normalize(u_eye - p) * u_bias;
  gl_Position = u_matrix * vec4(p, 1.0);
  v_up = a_top;
  // height above the table in the model's own metres, before the exaggeration
  v_metres = (a_metres + u_lift.x) * a_top;
  v_normal = a_normal;
  v_facing = dot(a_normal, u_eye.xy - a_pos);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in float v_up;
in float v_metres;
in vec2 v_normal;
in float v_facing;
uniform vec2 u_base;
uniform vec3 u_sun;
uniform vec3 u_wall;
uniform vec3 u_foot;
uniform vec4 u_rim;
out vec4 fragColor;
void main() {
  if (v_facing <= 0.0) discard; // a side turned away from the camera
  vec2 n = normalize(vec2(v_normal.x, -v_normal.y));
  float sun = max(dot(vec3(n, 0.0), u_sun), 0.0);
  vec3 color = mix(u_foot, u_wall, smoothstep(0.0, 0.9, v_up));
  // above the base, the ground's own profile along the border, a shade lighter
  float soil = smoothstep(-0.5, 0.5, (v_metres - u_base.x) / max(fwidth(v_metres), 1e-3));
  // the base in layers of equal thickness, every other one a shade lighter, a dark seam between them; faded out where
  // a layer would be only a few pixels tall
  float layer = v_metres / u_base.y;
  float w = fwidth(layer);
  float detail = (1.0 - smoothstep(0.1, 0.25, w)) * (1.0 - soil);
  float seam = 1.0 - smoothstep(0.5 * w, 1.5 * w, abs(fract(layer - 0.5) - 0.5));
  color *= 1.0 + detail * (0.07 * mod(floor(layer), 2.0) - 0.3 * seam);
  color = mix(color, min(u_wall * 1.3 + 0.04, vec3(1.0)), 0.75 * soil);
  color *= ${AMBIENT.toFixed(2)} + ${DIRECT.toFixed(2)} * sun;
  // a hairline of light where the sides meet the ground, about a pixel and a half wide
  float rim = 1.0 - smoothstep(0.0, 1.5 * fwidth(v_up), 1.0 - v_up);
  fragColor = vec4(mix(color, u_rim.rgb, rim * u_rim.a), 1.0);
}`;

export class BlockWalls implements maplibregl.CustomLayerInterface {
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;
  private map: maplibregl.Map | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: Program | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffers: WebGLBuffer[] = [];
  private readonly rings: MercatorRing[];
  /** the walls, once the ground's elevation along the border is known */
  private geometry: { vertices: Float32Array; indices: Uint32Array } | null = null;
  private count = 0;
  private colors: { wall: Rgba; foot: Rgba; rim: Rgba };
  private visible = false;
  /** width of the ground's step at the border, in elevation samples */
  private step = 1;

  constructor(
    readonly id: string,
    rings: readonly Ring[],
    colors: WallColors,
    private readonly shape: ModelShape,
  ) {
    this.rings = wallRings(rings);
    this.colors = parse(colors);
  }

  /** Stand the walls on the ground: its true elevation along the border, which the raised tiles also carry. */
  setGround(ground: GroundSampler): void {
    const { vertices, indices } = wallGeometry(this.rings, ground, STRETCH);
    this.geometry = { vertices, indices };
    this.upload();
    this.map?.triggerRepaint();
  }

  setVisible(on: boolean): void {
    this.visible = on;
    this.map?.triggerRepaint();
  }

  /** The ground follows every elevation sample, or only every `samples`: the step to hide is that much wider. */
  setStep(samples: number): void {
    this.step = samples;
    this.map?.triggerRepaint();
  }

  setColors(colors: WallColors): void {
    this.colors = parse(colors);
    this.map?.triggerRepaint();
  }

  onAdd(map: maplibregl.Map, context: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.dispose(); // the map does not always say when it has let go of its layers
    const gl = (this.gl = context as WebGL2RenderingContext);
    this.map = map;
    this.attempt(gl, () => {
      this.program = createProgram(gl, VERTEX, FRAGMENT);
      this.upload();
    });
  }

  /** Do something on the graphics card; where that cannot be done, the model goes on without its sides, and says why. */
  private attempt(gl: WebGL2RenderingContext, work: () => void): void {
    try {
      work();
    } catch (e) {
      if (gl.isContextLost()) return; // done again on the next context
      this.dispose();
      console.warn('The sides of the scale model cannot be drawn here; the map goes on without them.', e);
    }
  }

  /** The walls into GPU buffers, once both the context and the ground are there. */
  private upload(): void {
    const { gl, geometry } = this;
    if (!gl || !geometry) return;
    this.release();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vertices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.vertices, gl.STATIC_DRAW);
    const bytes = WALL_STRIDE * 4;
    for (const [slot, size, offset] of [
      [0, 2, 0],
      [1, 2, 8],
      [2, 1, 16],
      [3, 1, 20],
    ] as const) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, bytes, offset);
    }
    const indices = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.vao = vao;
    this.buffers = [vertices, indices];
    this.count = geometry.indices.length;
  }

  private release(): void {
    const gl = this.gl;
    if (!gl) return;
    for (const b of this.buffers) gl.deleteBuffer(b);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.buffers = [];
    this.vao = null;
  }

  private dispose(): void {
    this.release();
    this.program?.dispose();
    this.program = null;
  }

  onRemove(): void {
    this.dispose();
    [this.gl, this.map] = [null, null];
  }

  render(gl: WebGL2RenderingContext, args: maplibregl.CustomRenderMethodInput): void {
    const { map, program, vao } = this;
    if (!this.visible || !map || !program || !vao || !map.getTerrain()) return;
    this.attempt(gl, () => this.draw(gl, map, program, vao, args.defaultProjectionData.mainMatrix));
  }

  private draw(gl: WebGL2RenderingContext, map: maplibregl.Map, program: Program, vao: WebGLVertexArrayObject, matrix: ArrayLike<number>): void {
    const eye = eyeOf(matrix);
    if (!eye) return;
    // about the width of the step at the border, at this zoom
    const cell = this.step / (120 * 2 ** map.getZoom());
    program.use();
    gl.uniformMatrix4fv(program.at('u_matrix'), false, new Float32Array(matrix));
    gl.uniform3f(program.at('u_eye'), eye[0], eye[1], eye[2]);
    gl.uniform2f(program.at('u_lift'), this.shape.plinth, map.terrain?.exaggeration ?? this.shape.exaggeration);
    gl.uniform2f(program.at('u_base'), this.shape.plinth, STRATUM);
    gl.uniform1f(program.at('u_flare'), 1.2 * cell);
    gl.uniform1f(program.at('u_bias'), 1.5 * cell);
    gl.uniform3f(program.at('u_sun'), ...SUN);
    const { wall, foot, rim } = this.colors;
    gl.uniform3f(program.at('u_wall'), wall[0], wall[1], wall[2]);
    gl.uniform3f(program.at('u_foot'), foot[0], foot[1], foot[2]);
    gl.uniform4f(program.at('u_rim'), rim[0], rim[1], rim[2], rim[3]);
    gl.bindVertexArray(vao);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }
}

const parse = (c: WallColors) => ({ wall: parseColor(c.wall), foot: parseColor(c.foot), rim: parseColor(c.rim) });
