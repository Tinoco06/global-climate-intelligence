import type { FieldData } from '../fields';
import type { Mesh } from './mesh';

/** Thin helpers over WebGL 2: every call that can fail says what failed. */

export interface Program {
  /** Draw with this program from now on. Throws, each time, when it did not compile. */
  use: () => void;
  /** location of a uniform; null when the compiler removed it, which WebGL ignores */
  at: (name: string) => WebGLUniformLocation | null;
  dispose: () => void;
}

/** Attribute slot of the positions, shared by every program so one vertex array serves them all. */
const POSITION = 0;

function shaderOf(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('The browser could not create a shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

function whyNotLinked(gl: WebGL2RenderingContext, handle: WebGLProgram, shaders: readonly WebGLShader[]): string {
  const bad = shaders.find((s) => !gl.getShaderParameter(s, gl.COMPILE_STATUS));
  return bad
    ? `Shader did not compile: ${gl.getShaderInfoLog(bad) ?? 'no details'}`
    : `Program did not link: ${gl.getProgramInfoLog(handle) ?? 'no details'}`;
}

/**
 * A program for the GPU, whose `samplers` read the given texture units. Making one only hands it to the browser, which
 * compiles it on its own time; asking how that went would wait for the end, so it is asked when the program is first
 * used. Made well before that, a program costs the first drawing nothing.
 */
export function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string, samplers: Readonly<Record<string, number>> = {}): Program {
  const handle = gl.createProgram();
  const shaders = [shaderOf(gl, gl.VERTEX_SHADER, vertex), shaderOf(gl, gl.FRAGMENT_SHADER, fragment)];
  for (const s of shaders) gl.attachShader(handle, s);
  gl.bindAttribLocation(handle, POSITION, 'a_pos');
  gl.linkProgram(handle);
  const locations = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string): WebGLUniformLocation | null => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(handle, name));
    return locations.get(name) ?? null;
  };
  const release = (): void => shaders.splice(0).forEach((s) => gl.deleteShader(s));
  let ready = false;
  return {
    use: () => {
      if (!ready && !gl.getProgramParameter(handle, gl.LINK_STATUS)) throw new Error(whyNotLinked(gl, handle, shaders));
      gl.useProgram(handle);
      if (ready) return;
      ready = true;
      release();
      for (const [name, unit] of Object.entries(samplers)) gl.uniform1i(at(name), unit);
    },
    at,
    dispose: () => {
      release();
      gl.deleteProgram(handle);
    },
  };
}

export interface MeshRange {
  /** number of indices */
  count: number;
  /** offset of the first index, in bytes */
  offset: number;
}

export interface MeshSet {
  bind: () => void;
  ranges: MeshRange[];
  dispose: () => void;
}

/** Several meshes in one vertex and one index buffer, drawn by range. */
export function createMeshes(gl: WebGL2RenderingContext, meshes: readonly Mesh[]): MeshSet {
  const positions = new Float32Array(meshes.reduce((n, m) => n + m.positions.length, 0));
  const indices = new Uint32Array(meshes.reduce((n, m) => n + m.indices.length, 0));
  const ranges: MeshRange[] = [];
  let p = 0;
  let i = 0;
  for (const m of meshes) {
    const base = p / 2;
    positions.set(m.positions, p);
    indices.set(m.indices.map((v) => v + base), i);
    ranges.push({ count: m.indices.length, offset: i * Uint32Array.BYTES_PER_ELEMENT });
    p += m.positions.length;
    i += m.indices.length;
  }
  const vao = gl.createVertexArray();
  const vertices = gl.createBuffer();
  const elements = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(POSITION);
  gl.vertexAttribPointer(POSITION, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {
    bind: () => gl.bindVertexArray(vao),
    ranges,
    dispose: () => {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(vertices);
      gl.deleteBuffer(elements);
    },
  };
}

export interface FieldTextures {
  values: WebGLTexture;
  classes: WebGLTexture;
  palette: WebGLTexture;
  dispose: () => void;
}

function nearest(gl: WebGL2RenderingContext, target: number, filter: number = gl.NEAREST): void {
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/** RGBA strip, one texel per entry; `smooth` lets the GPU blend neighbouring entries (the continuous ramp). */
export function createStrip(gl: WebGL2RenderingContext, rgba: Uint8Array, smooth: boolean): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rgba.length / 4, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  nearest(gl, gl.TEXTURE_2D, smooth ? gl.LINEAR : gl.NEAREST);
  return texture;
}

/** A texture read texel by texel, never filtered: numbers for a shader to look up. */
export function createTable(gl: WebGL2RenderingContext, internal: number, width: number, height: number, format: number, type: number, data: ArrayBufferView): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  // rows of any length, and every number as it is
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  nearest(gl, gl.TEXTURE_2D);
  return texture;
}

/** Every date of a field as texture arrays: values in 32-bit float, classes as integers, neither ever filtered. */
export function uploadField(gl: WebGL2RenderingContext, field: FieldData, palette: Uint8Array): FieldTextures {
  const { nx, ny } = field.grid;
  const target = gl.TEXTURE_2D_ARRAY;

  const values = gl.createTexture();
  gl.bindTexture(target, values);
  if (field.values) {
    gl.texStorage3D(target, 1, gl.R32F, nx, ny, field.layers);
    gl.texSubImage3D(target, 0, 0, 0, 0, nx, ny, field.layers, gl.RED, gl.FLOAT, field.values);
  } else {
    // The sampler still needs a texture; a class-only field never reads it.
    gl.texStorage3D(target, 1, gl.R32F, 1, 1, 1);
  }
  nearest(gl, target);

  const classes = gl.createTexture();
  gl.bindTexture(target, classes);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texStorage3D(target, 1, gl.R8UI, nx, ny, field.layers);
  gl.texSubImage3D(target, 0, 0, 0, 0, nx, ny, field.layers, gl.RED_INTEGER, gl.UNSIGNED_BYTE, field.classes);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  nearest(gl, target);

  const strip = createStrip(gl, palette, false);
  return {
    values,
    classes,
    palette: strip,
    dispose: () => {
      gl.deleteTexture(values);
      gl.deleteTexture(classes);
      gl.deleteTexture(strip);
    },
  };
}

/** Textures of the right kinds with nothing in them, for a program that must run while there is no data. */
export function emptyField(gl: WebGL2RenderingContext): FieldTextures {
  const array = (format: number): WebGLTexture => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, 1, 1, 1);
    nearest(gl, gl.TEXTURE_2D_ARRAY);
    return texture;
  };
  const [values, classes, palette] = [array(gl.R32F), array(gl.R8UI), createStrip(gl, new Uint8Array(4), false)];
  return {
    values,
    classes,
    palette,
    dispose: () => {
      for (const t of [values, classes, palette]) gl.deleteTexture(t);
    },
  };
}
