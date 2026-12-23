import { describe, expect, it } from 'vitest';
import { version } from 'maplibre-gl/package.json';

describe('MapLibre', () => {
  it('is the version ground.ts was written against', () => {
    // ground.ts repeats the vertex shader of MapLibre's terrain and reads its tiles, mesh and elevation. Before
    // changing this number, compare terrain.vertex.glsl, get_elevation (_prelude.vertex.glsl) and render/terrain.ts.
    expect(version).toBe('6.22.0');
  });
});
