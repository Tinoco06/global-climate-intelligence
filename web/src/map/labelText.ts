import { luminance } from '../domain/color';
import { parseColor } from './gl/color';

/** Which text reads best over a colour of the map. */
export type Ink = 'dark' | 'light';

/** Luminance at which the dark and the white label inks contrast equally with the ground. */
const EVEN_CONTRAST = 0.19;

/** Colour seen through a veil of `strength` (0–1), both as #rrggbb. */
export function veiled(color: string, veil: string, strength: number): string {
  const a = parseColor(color);
  const b = parseColor(veil);
  const channel = (i: 0 | 1 | 2) =>
    Math.round((a[i] + (b[i] - a[i]) * strength) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

export function inkOver(color: string): Ink {
  return luminance(color) > EVEN_CONTRAST ? 'dark' : 'light';
}

/** Long names take two balanced lines, so that they fit inside narrow departments: "Francisco / Morazán". */
export function nameLines(name: string, longest = 11): string[] {
  if (name.length <= longest) return [name];
  const words = name.split(' ');
  return words.slice(1).reduce<string[]>(
    (best, _, i) => {
      const lines = [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')];
      const width = (l: readonly string[]) => Math.max(...l.map((s) => s.length));
      return width(lines) < width(best) ? lines : best;
    },
    [name],
  );
}
