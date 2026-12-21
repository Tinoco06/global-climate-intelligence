import type * as maplibregl from 'maplibre-gl';
import type { BoundaryProps, FeatureCollection } from '../types';
import { easeInOutCubic } from '../motion';
import { outlines, traceGradient } from './layers';

/** The outline of the selected departments: drawn once along their border, then still. */
export class SelectionOutline {
  private ids: readonly string[] = [];
  private progress = 1;
  private frame = 0;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly boundaries: FeatureCollection<BoundaryProps>,
    private color: string,
  ) {
    this.paint();
  }

  show(ids: readonly string[], ms: number): void {
    if (ids.join() === this.ids.join()) return;
    this.ids = [...ids];
    cancelAnimationFrame(this.frame);
    this.progress = ms > 0 && ids.length ? 0 : 1;
    this.paint();
    this.sync();
    if (this.progress < 1) this.trace(performance.now(), ms);
  }

  setColor(color: string): void {
    this.color = color;
    this.paint();
  }

  /** Hand the outline to the map again, after the map had to rebuild its style. */
  sync(): void {
    this.map.getSource<maplibregl.GeoJSONSource>('selection')?.setData(outlines(this.boundaries, this.ids) as never);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
  }

  private trace(start: number, ms: number): void {
    this.frame = requestAnimationFrame(() => {
      const t = Math.min(1, (performance.now() - start) / ms);
      this.progress = easeInOutCubic(t);
      this.paint();
      if (t < 1) this.trace(start, ms);
    });
  }

  private paint(): void {
    if (this.map.getLayer('selected-line')) {
      this.map.setPaintProperty('selected-line', 'line-gradient', traceGradient(this.color, this.progress) as never);
    }
  }
}
