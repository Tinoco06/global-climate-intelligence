import { TILE_PIXELS } from '../geometry';

/**
 * Shaders of the climate layer (WebGL 2). The geometry is the country polygon, so clipping is exact; the fragment
 * shader works out which grid cell it is in from its own position, so cells line up at every zoom.
 *
 * Interpolation rules are those of sample.ts (tested there): never fill a cell without data, leave missing
 * neighbours out and renormalise, limit the bicubic result to the four nearest values.
 * Classes are only ever read for the cell under the fragment; they are never interpolated.
 */

/** Dates that can be on screen at once while one fades into the next. */
export const MAX_SLOTS = 3;

/** Soft edge of the opening disc that shows the data, degrees. */
export const REVEAL_FEATHER_DEG = 1.2;

/**
 * Spacing of the no-data hatch, in CSS pixels. A power of two, so the hatch also runs on across the square textures
 * that cover the terrain in the 3D view.
 */
export const HATCH_PERIOD = 8;

export const VERTEX = `#version 300 es
precision highp float;
in vec2 a_pos;
uniform mat4 u_matrix;
out highp vec2 v_merc;
void main() {
  v_merc = a_pos;
  gl_Position = u_matrix * vec4(a_pos, 0.0, 1.0);
}`;

/**
 * The data at a position, for every surface it is drawn on. A shader that includes it first sets g_hatch, the hatch
 * of the areas without data, which each surface lays out in its own way, and g_ground.
 */
const DATA = `#version 300 es
precision highp float;
precision highp sampler2DArray;
precision highp usampler2DArray;

in highp vec2 v_merc;
out vec4 o_color;

uniform sampler2DArray u_values;   // R32F, one layer per date
uniform usampler2DArray u_classes; // R8UI, one layer per date
uniform sampler2D u_ramp;          // continuous ramp
uniform sampler2D u_palette;       // one texel per class

uniform vec4 u_grid;      // lon0, lat0 of the first cell centre, cell size, unused
uniform ivec2 u_size;     // cells across, cells up
uniform vec2 u_domain;    // value range of the ramp
uniform int u_layers[${MAX_SLOTS}];
uniform float u_weights[${MAX_SLOTS}];
uniform float u_smooth;   // 1 interpolated view, 0 native grid
uniform bool u_bicubic;
uniform bool u_hasValues; // false for class-only fields, which are never interpolated
uniform float u_alpha;
uniform float u_dpr;
uniform vec4 u_gapFill;   // no data: ground and hatch
uniform vec4 u_gapLine;
uniform vec4 u_cellLine;  // native grid lines once cells are large enough
uniform ivec2 u_hover;    // cell under the pointer, (-1, -1) for none
uniform vec4 u_hoverLine;
uniform vec4 u_hoverRing;
uniform vec3 u_reveal;    // opening: centre (lon, lat) and radius in degrees of the shown disc; negative shows all

const float PI = 3.141592653589793;
const float MISSING = -9998.0;
const uint NO_CLASS = 255u;
const float REVEAL_FEATHER = ${REVEAL_FEATHER_DEG.toFixed(2)}; // soft edge of the opening disc, degrees

float g_hatch;  // 0 on a line of the no-data hatch, 1 between lines
float g_ground; // on the 3D ground, CSS pixels per mercator unit of the tile drawn there; 0 on a flat surface

bool inside(ivec2 c) { return c.x >= 0 && c.y >= 0 && c.x < u_size.x && c.y < u_size.y; }
float valueAt(ivec2 c, int layer) { return inside(c) ? texelFetch(u_values, ivec3(c, layer), 0).r : -9999.0; }
uint classAt(ivec2 c, int layer) { return inside(c) ? texelFetch(u_classes, ivec3(c, layer), 0).r : NO_CLASS; }

vec4 cubic(float t) {
  return vec4(((-0.5 * t + 1.0) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1.0,
              ((-1.5 * t + 2.0) * t + 0.5) * t, (0.5 * t - 0.5) * t * t);
}

float interpolated(vec2 g, int layer) {
  ivec2 c = ivec2(floor(g));
  vec2 f = g - floor(g);
  float v00 = valueAt(c, layer);
  float v10 = valueAt(c + ivec2(1, 0), layer);
  float v01 = valueAt(c + ivec2(0, 1), layer);
  float v11 = valueAt(c + ivec2(1, 1), layer);
  vec4 v = vec4(v00, v10, v01, v11);
  vec4 ok = step(vec4(MISSING), v);
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) * ok;
  float total = w.x + w.y + w.z + w.w;
  if (total < 1e-5) return -9999.0;
  float linear = dot(v * ok, w) / total;
  if (!u_bicubic || ok.x + ok.y + ok.z + ok.w < 4.0) return linear;
  vec4 wx = cubic(f.x);
  vec4 wy = cubic(f.y);
  float sum = 0.0;
  for (int b = 0; b < 4; b++) {
    for (int a = 0; a < 4; a++) {
      float s = valueAt(c + ivec2(a - 1, b - 1), layer);
      if (s < MISSING) return linear;
      sum += s * wx[a] * wy[b];
    }
  }
  return clamp(sum, min(min(v.x, v.y), min(v.z, v.w)), max(max(v.x, v.y), max(v.z, v.w)));
}

vec3 rampColor(float v) {
  float t = (v - u_domain.x) / (u_domain.y - u_domain.x);
  float n = float(textureSize(u_ramp, 0).x);
  return textureLod(u_ramp, vec2((clamp(t, 0.0, 1.0) * (n - 1.0) + 0.5) / n, 0.5), 0.0).rgb;
}

vec4 gap() { return mix(u_gapLine, u_gapFill, g_hatch); }

vec4 classColor(ivec2 c, int layer) {
  uint k = classAt(c, layer);
  return k == NO_CLASS ? gap() : vec4(texelFetch(u_palette, ivec2(int(k), 0), 0).rgb, 1.0);
}

// Native cell colour, with the boundary between two cells softened over one pixel so edges stay crisp in motion.
vec4 nativeColor(vec2 g, vec2 px, int layer) {
  vec2 s = g + 0.5;
  ivec2 c = ivec2(floor(s));
  vec2 f = s - floor(s);
  vec2 toward = vec2(f.x < 0.5 ? -1.0 : 1.0, f.y < 0.5 ? -1.0 : 1.0);
  vec2 edge = min(f, 1.0 - f) / max(px, vec2(1e-6));
  vec2 m = 0.5 * (1.0 - clamp(edge * 2.0, 0.0, 1.0));
  vec4 here = classColor(c, layer);
  if (m.x <= 0.0 && m.y <= 0.0) return here;
  vec4 nx = classColor(c + ivec2(int(toward.x), 0), layer);
  vec4 ny = classColor(c + ivec2(0, int(toward.y)), layer);
  vec4 nd = classColor(c + ivec2(int(toward.x), int(toward.y)), layer);
  return mix(mix(here, nx, m.x), mix(ny, nd, m.x), m.y);
}

vec4 colorFor(vec2 g, vec2 px, int layer) {
  ivec2 cell = ivec2(floor(g + 0.5));
  float s = u_hasValues ? u_smooth : 0.0;
  vec4 native = s < 1.0 ? nativeColor(g, px, layer) : vec4(0.0);
  if (s <= 0.0) return native;
  vec4 soft;
  if (valueAt(cell, layer) < MISSING) {
    soft = gap();
  } else {
    float v = interpolated(g, layer);
    soft = v < MISSING ? gap() : vec4(rampColor(v), 1.0);
  }
  return s >= 1.0 ? soft : mix(native, soft, s);
}

/** Longitude and latitude here, and as columns and rows of the grid, from the centre of its first cell. */
vec2 placeHere() { return vec2(v_merc.x * 360.0 - 180.0, degrees(atan(sinh(PI * (1.0 - 2.0 * v_merc.y))))); }
vec2 onGrid(vec2 place) { return (place - u_grid.xy) / u_grid.z; }

/**
 * Premultiplied colour of the data at a place, with its opacity and the opening's disc. The pixel spans px of the grid:
 * asked from outside, so that nothing in here depends on the pixels around, and a shader may skip it all.
 */
vec4 dataAt(vec2 place, vec2 px) {
  vec2 g = onGrid(place);
  vec4 color = vec4(0.0);
  for (int i = 0; i < ${MAX_SLOTS}; i++) {
    if (u_weights[i] > 0.0) color += colorFor(g, px, u_layers[i]) * u_weights[i];
  }

  // Size of the native cell and distance to its edge, in CSS pixels. The ground is measured as if seen from straight
  // above, so that the camera's lean changes nothing in what is drawn on it.
  vec2 cell = g_ground > 0.0 ? vec2(1.0, 1.0 / cos(radians(place.y))) * u_grid.z / 360.0 * g_ground : 1.0 / (px * u_dpr);
  vec2 f = fract(g + 0.5);
  vec2 toEdge = min(f, 1.0 - f) * cell;
  float edge = min(toEdge.x, toEdge.y);

  // Hairlines between native cells, only when a cell is wide enough for them to help rather than clutter; on the
  // ground, blurred where they get smaller than the pixels.
  float lines = (1.0 - (u_hasValues ? u_smooth : 0.0)) * smoothstep(13.0, 26.0, min(cell.x, cell.y));
  if (lines > 0.0) {
    vec2 blur = g_ground > 0.0 ? 0.5 * px * cell : vec2(0.0);
    vec2 line = 1.0 - smoothstep(0.35 - blur, 0.9 + blur, toEdge);
    color.rgb = mix(color.rgb, u_cellLine.rgb, max(line.x, line.y) * lines * u_cellLine.a);
  }

  // Footprint of the cell under the pointer: the real size of one value, in both views.
  if (ivec2(floor(g + 0.5)) == u_hover) {
    float ring = 1.0 - smoothstep(1.9, 2.6, edge);
    float line = 1.0 - smoothstep(0.9, 1.5, edge);
    color.rgb = mix(color.rgb, u_hoverRing.rgb, ring * u_hoverRing.a);
    color.rgb = mix(color.rgb, u_hoverLine.rgb, line * u_hoverLine.a);
  }

  // The opening shows the published field from the centre of the country outwards: only how much of it is visible
  // changes, never a value or a colour.
  float shown = u_reveal.z < 0.0 ? 1.0 : 1.0 - smoothstep(u_reveal.z - REVEAL_FEATHER, u_reveal.z, distance(place, u_reveal.xy));

  float a = color.a * u_alpha * shown;
  return vec4(color.rgb * a, a);
}
`;

/** The data on the flat map, inside the country polygon, and in the terrain's textures. */
export const FRAGMENT = `${DATA}
uniform float u_anchor;   // phase of the hatch, so it stays fixed to the ground while the map moves

void main() {
  float period = ${HATCH_PERIOD}.0 * u_dpr;
  float d = abs(mod(gl_FragCoord.x + gl_FragCoord.y - u_anchor, period) - period * 0.5);
  g_hatch = smoothstep(0.35 * u_dpr, 1.15 * u_dpr, d);
  g_ground = 0.0;
  vec2 place = placeHere();
  o_color = dataAt(place, fwidth(onGrid(place)));
}`;

/**
 * The ground of Honduras in 3D (GROUND_VERTEX), always opaque: the land, the data over it, the veil over the departments
 * out of focus, and on top what the map has printed on the tile, which is cut out where the country is.
 */
export const surfaceFragment = (departments: number): string => `${DATA}
in highp vec2 v_tile;
uniform vec4 u_place; // as in GROUND_VERTEX
uniform sampler2D u_print; // what the map has printed on this tile, premultiplied
uniform vec3 u_land;
uniform sampler2D u_departments;  // which department each texel is in, 0 for none
uniform vec4 u_departmentsAt;     // left and top of that map, and texels per mercator unit in x and y
uniform vec4 u_veil;              // colour and opacity of the veil at full strength; no opacity while there is none
uniform float u_dim[${departments + 1}]; // how much of the veil each department has now

/** Strength of the veil here, softened over one texel along a border between departments. */
float veilHere() {
  vec2 p = (v_merc - u_departmentsAt.xy) * u_departmentsAt.zw - 0.5;
  ivec2 c = ivec2(floor(p));
  vec2 f = p - floor(p);
  ivec2 last = textureSize(u_departments, 0) - 1;
  float sum = 0.0;
  float total = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    int id = int(texelFetch(u_departments, clamp(c + o, ivec2(0), last), 0).r * 255.0 + 0.5);
    if (id == 0) continue; // beyond the border: the veil keeps its strength up to the coast
    float w = mix(1.0 - f.x, f.x, float(o.x)) * mix(1.0 - f.y, f.y, float(o.y));
    sum += w * u_dim[id];
    total += w;
  }
  return total > 0.0 ? sum / total : 0.0;
}

void main() {
  // all that looks at the pixels around comes first: past the test below only some of them go on
  vec4 print = texture(u_print, vec2(v_tile.x, 1.0 - v_tile.y));
  vec2 place = placeHere();
  vec2 px = fwidth(onGrid(place));
  // the hatch belongs to the ground: the same lines in every tile, blurred where they get smaller than the pixels
  float along = (v_tile.x + 1.0 - v_tile.y) * ${TILE_PIXELS}.0; // CSS pixels at the tile's own zoom
  float blur = 0.5 * fwidth(along);
  if (print.a > 0.998) { // the sea and the neighbours: nothing shows through
    o_color = vec4(print.rgb, 1.0);
    return;
  }
  float d = abs(mod(along, ${HATCH_PERIOD}.0) - ${HATCH_PERIOD / 2}.0);
  g_hatch = smoothstep(min(0.35 - blur, 0.3), 1.15 + blur, d);
  g_ground = ${TILE_PIXELS}.0 / u_place.z;
  vec4 data = dataAt(place, px);
  vec3 color = u_land * (1.0 - data.a) + data.rgb;
  if (u_veil.a > 0.0) color = mix(color, u_veil.rgb, u_veil.a * veilHere());
  o_color = vec4(print.rgb + color * (1.0 - print.a), 1.0);
}`;

/** One flat colour over a mesh: the veil, the cut-out of the country, and the map of departments. */
export const FLAT_FRAGMENT = `#version 300 es
precision mediump float;
uniform vec4 u_color; // premultiplied
out vec4 o_color;
void main() { o_color = u_color; }`;
