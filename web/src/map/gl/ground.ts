import type * as maplibregl from 'maplibre-gl';
import type { Program } from './gpu';
import { EXTENT, type GroundMesh } from './groundMesh';
import { tilePlace, tileTouches, type MercatorBox } from './surface';

/**
 * The 3D ground, drawn by us with MapLibre's own tiles, mesh and elevation. What is drawn this way lies exactly on the
 * map's terrain and costs one pass over it, instead of drawing every terrain texture again whenever it changes.
 *
 * This is the only place that reads MapLibre's terrain from the inside. It is written against the pinned version
 * (maplibre.test.ts fails when that changes); callers fall back to the terrain's textures, the public way, on an error.
 */

/** Texture units of what the map has printed on a tile and of its elevation: after those of the climate data. */
const PRINT_UNIT = 6;
const ELEVATION_UNIT = 7;

/**
 * The vertex shader of MapLibre's terrain (terrain.vertex.glsl and get_elevation in _prelude.vertex.glsl), plus the
 * position on the map. `invariant` with the same expressions gives the same depth as the map's own terrain.
 */
export const GROUND_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos3d;
uniform mat4 u_projection_matrix;
uniform sampler2D u_terrain;
uniform highp mat4 u_terrain_matrix;
uniform highp vec4 u_terrain_unpack;
uniform highp float u_terrain_dim;
uniform highp float u_terrain_exaggeration;
uniform float u_ele_delta;
uniform vec4 u_place; // where the tile starts, from the origin the layer chose, and the length of its side; w unused
out highp vec2 v_merc;
out highp vec2 v_tile;
invariant gl_Position;
float ele(ivec2 pos) {
  vec4 rgb = (texelFetch(u_terrain, pos, 0) * 255.0) * u_terrain_unpack;
  return rgb.r + rgb.g + rgb.b - u_terrain_unpack.a;
}
float get_elevation(vec2 pos) {
  vec2 coord = (u_terrain_matrix * vec4(pos, 0.0, 1.0)).xy * u_terrain_dim + 1.5;
  vec2 f = fract(coord);
  ivec2 c = ivec2(floor(coord));
  ivec2 hi = textureSize(u_terrain, 0) - 1;
  float tl = ele(clamp(c, ivec2(0), hi));
  float tr = ele(clamp(c + ivec2(1, 0), ivec2(0), hi));
  float bl = ele(clamp(c + ivec2(0, 1), ivec2(0), hi));
  float br = ele(clamp(c + ivec2(1, 1), ivec2(0), hi));
  float elevation = mix(mix(tl, tr, f.x), mix(bl, br, f.x), f.y);
  return elevation * u_terrain_exaggeration;
}
void main() {
  float ele = get_elevation(a_pos3d.xy);
  float ele_delta = a_pos3d.z == 1.0 ? u_ele_delta : 0.0;
  v_tile = a_pos3d.xy / ${EXTENT}.0;
  v_merc = u_place.xy + v_tile * u_place.z;
  gl_Position = u_projection_matrix * vec4(a_pos3d.xy, ele - ele_delta, 1.0);
}`;

interface GroundTile {
  matrix: Float32Array;
  place: readonly [x: number, y: number, size: number];
  /** what the map has printed on the tile: all its layers that lie on the ground */
  print: WebGLTexture;
  elevation: { texture: WebGLTexture; matrix: Float32Array; unpack: readonly number[]; dim: number; exaggeration: number };
}

/** What one frame of the ground is drawn with: its tiles start with the nearest, which hide parts of those behind. */
export interface GroundFrame {
  tiles: readonly GroundTile[];
  mesh: { vertices: WebGLBuffer; stride: number; indices: WebGLBuffer; count: number };
  skirt: number;
}

/**
 * The ground under `box` in this frame, or under the whole country without one; null when there is none in view. The
 * tiles of the bare table, on which nothing is drawn, are left out. To be called once the map has printed its textures,
 * and before touching the graphics state: it may upload elevation and the mesh through MapLibre.
 */
export function groundFrame(map: maplibregl.Map, input: maplibregl.CustomRenderMethodInput, box: MercatorBox | null): GroundFrame | null {
  const terrain = map.terrain;
  if (!terrain) return null;
  const meshOf = ({ tileID }: { tileID: maplibregl.OverscaledTileID }) => terrain.getTerrainMesh(tileID, false) as GroundMesh;
  const wanted = ({ canonical, wrap }: maplibregl.OverscaledTileID) => !box || tileTouches(canonical, box, wrap);
  const inView = terrain.tileManager.getRenderableTiles().filter((tile) => wanted(tile.tileID) && !meshOf(tile).isTable);
  const first = inView[0];
  if (!first) return null;
  const mesh = meshOf(first); // the same for all of them
  const tiles = inView.map((tile): GroundTile => {
    const { tileID } = tile;
    const data = terrain.getTerrainData(tileID);
    const { mainMatrix } = input.getProjectionData({ tileID: { canonical: tileID.canonical, wrap: tileID.wrap }, applyTerrainMatrix: false, applyGlobeMatrix: true });
    return {
      matrix: Float32Array.from(mainMatrix),
      place: tilePlace(tileID.canonical, tileID.wrap),
      print: map.painter.renderToTexture.getTexture(tile).texture,
      elevation: {
        texture: data.texture,
        matrix: Float32Array.from(data.u_terrain_matrix),
        unpack: data.u_terrain_unpack,
        dim: data.u_terrain_dim,
        exaggeration: data.u_terrain_exaggeration,
      },
    };
  });
  // how far the middle of a tile is from the camera: the fourth coordinate its matrix gives
  const depth = ({ matrix: m }: GroundTile) => ((m[3]! + m[7]!) * EXTENT) / 2 + m[15]!;
  tiles.sort((a, b) => depth(a) - depth(b));
  const triangles = mesh.segments.get().reduce((n, s) => n + s.primitiveLength, 0);
  return {
    tiles,
    mesh: { vertices: mesh.vertexBuffer.buffer, stride: mesh.vertexBuffer.itemSize, indices: mesh.indexBuffer.buffer, count: triangles * 3 },
    skirt: terrain.getSkirtLength(map.getZoom()),
  };
}

/** Draws ground frames; keeps the vertex array of MapLibre's mesh between them. */
export class GroundPainter {
  private vao: WebGLVertexArrayObject | null = null;
  private vertices: WebGLBuffer | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {}

  /**
   * Draw the frame with a program made from GROUND_VERTEX, whose own uniforms are already set; one with a sampler
   * `u_print` reads there what the map has printed on the tile. Positions reach the fragments as offsets from `origin`
   * (mercator): small numbers keep their precision when the camera is close.
   */
  draw(frame: GroundFrame, program: Program, origin: readonly [number, number] = [0, 0]): void {
    const { gl } = this;
    this.bind(frame.mesh);
    const printed = program.at('u_print');
    gl.uniform1i(printed, PRINT_UNIT);
    gl.uniform1i(program.at('u_terrain'), ELEVATION_UNIT);
    gl.uniform1f(program.at('u_ele_delta'), frame.skirt);
    // the same side of the ground as the map draws
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    for (const { matrix, place, print, elevation } of frame.tiles) {
      if (printed) {
        gl.activeTexture(gl.TEXTURE0 + PRINT_UNIT);
        gl.bindTexture(gl.TEXTURE_2D, print);
      }
      gl.activeTexture(gl.TEXTURE0 + ELEVATION_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, elevation.texture);
      gl.uniformMatrix4fv(program.at('u_projection_matrix'), false, matrix);
      gl.uniformMatrix4fv(program.at('u_terrain_matrix'), false, elevation.matrix);
      gl.uniform4fv(program.at('u_terrain_unpack'), elevation.unpack);
      gl.uniform1f(program.at('u_terrain_dim'), elevation.dim);
      gl.uniform1f(program.at('u_terrain_exaggeration'), elevation.exaggeration);
      gl.uniform4f(program.at('u_place'), place[0] - origin[0], place[1] - origin[1], place[2], 0);
      gl.drawElements(gl.TRIANGLES, frame.mesh.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    if (this.vao) this.gl.deleteVertexArray(this.vao);
    this.vao = null;
    this.vertices = null;
  }

  private bind(mesh: GroundFrame['mesh']): void {
    const { gl } = this;
    if (this.vao && this.vertices === mesh.vertices) {
      gl.bindVertexArray(this.vao);
      return;
    }
    this.dispose();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertices);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.SHORT, false, mesh.stride, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
    this.vao = vao;
    this.vertices = mesh.vertices;
  }
}
