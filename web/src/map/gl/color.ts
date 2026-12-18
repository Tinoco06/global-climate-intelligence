/** Red, green, blue and opacity, each 0–1, not premultiplied. */
export type Rgba = readonly [number, number, number, number];

/** A `#rrggbb` or `rgb()/rgba()` colour, the two forms used by the map palettes and the data package. */
export function parseColor(css: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(css.trim());
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
  }
  const fn = /^rgba?\(([^)]+)\)$/i.exec(css.trim());
  const parts = fn?.[1]?.split(',').map((p) => Number(p.trim()));
  if (!parts || (parts.length !== 3 && parts.length !== 4) || parts.some((p) => !Number.isFinite(p))) {
    throw new Error(`Invalid colour: ${css}`);
  }
  const [r, g, b, a = 1] = parts as [number, number, number, number?];
  return [r / 255, g / 255, b / 255, a];
}

/** Colours as consecutive RGBA bytes, for a lookup texture. */
export function colorStrip(colors: readonly string[]): Uint8Array {
  return Uint8Array.from(colors.flatMap((c) => parseColor(c).map((v) => Math.round(v * 255))));
}
