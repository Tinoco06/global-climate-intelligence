import { describe, expect, it } from 'vitest';
import { version } from 'maplibre-gl/package.json';

describe('MapLibre', () => {
  it('is the version ground.ts was written against', () => {
    // ground.ts repeats the vertex shader of MapLibre's terrain and reads its tiles, mesh, elevation and textures;
    // groundMesh.ts takes the place of Terrain.getTerrainMesh. Before changing this number, compare terrain.vertex.glsl,
    // terrain.fragment.glsl, get_elevation (_prelude.vertex.glsl) and render/terrain.ts.
    // ClimateLayer.ts draws some tiles in the map's place. That needs the order of Painter.render: `prerender` of the
    // custom layers, then the terrain with its textures (render_to_texture.ts, draw_terrain.ts), then their `render`.
    // TerrainView.ts leaves out Painter.maybeDrawDepth: only the symbol and circle shaders may read what it draws.
    // tileZoom.ts repeats createCalculateTileZoomFunction with its default parameters (covering_tiles.ts).
    // GroundPrint.ts renews the terrain's textures, which render_to_texture.ts keeps while paint changes over time.
    // TerrainView.release takes the terrain from the map when the context is lost: Map.setTerrain would give its dead
    // textures back to the painter, for the next terrain to use (Terrain.destroy, Painter.releaseRTT).
    expect(version).toBe('6.22.0');
  });
});
