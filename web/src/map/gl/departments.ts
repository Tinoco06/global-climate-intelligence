import type { MeshRange, MeshSet, Program } from './gpu';
import type { MercatorBox } from './surface';

/** Texels across the country, where the card can hold as many: about 220 m each, close to a pixel when one department fills the view. */
const WIDTH = 3072;

/** Which department every place of the country is in, as a texture: 0 for none, then 1, 2, 3… in the order given. */
export interface DepartmentMap {
  texture: WebGLTexture;
  /** left and top in mercator, and texels per mercator unit in x and y */
  at: readonly [number, number, number, number];
}

/** Size of the map of departments over a box, its texels square. */
export function departmentMapSize([left, top, right, bottom]: MercatorBox, width: number): readonly [number, number] {
  return [width, Math.max(1, Math.round((width * (bottom - top)) / (right - left)))];
}

/** Matrix from mercator to the clip space of a texture over the box, whose first row is the box's top. */
export function boxMatrix([left, top, right, bottom]: MercatorBox): Float32Array {
  const [sx, sy] = [2 / (right - left), 2 / (bottom - top)];
  return Float32Array.of(sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 1, 0, -left * sx - 1, -top * sy - 1, 0, 1);
}

/**
 * Draw the map of departments, once. Leaves its own framebuffer and viewport set: to be called where the map sets its
 * own again (the custom layer's `prerender`).
 */
export function drawDepartmentMap(gl: WebGL2RenderingContext, flat: Program, meshes: MeshSet, departments: readonly MeshRange[], box: MercatorBox): DepartmentMap {
  const [width, height] = departmentMapSize(box, Math.min(WIDTH, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number));
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.viewport(0, 0, width, height);
  for (const test of [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.SCISSOR_TEST]) gl.disable(test);
  gl.colorMask(true, true, true, true);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  meshes.bind();
  flat.use();
  gl.uniformMatrix4fv(flat.at('u_matrix'), false, boxMatrix(box));
  departments.forEach((range, i) => {
    gl.uniform4f(flat.at('u_color'), (i + 1) / 255, 0, 0, 1);
    gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_INT, range.offset);
  });
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(target);
  return { texture, at: [box[0], box[1], width / (box[2] - box[0]), height / (box[3] - box[1])] };
}
