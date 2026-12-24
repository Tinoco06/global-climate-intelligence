import { vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { fakeGl } from './gl';

type Listener = (event: object) => void;
type Layer = { id: string; type: string } & Pick<maplibregl.CustomLayerInterface, 'onAdd' | 'onRemove'>;
type Move = Pick<maplibregl.EaseToOptions, 'center' | 'zoom' | 'pitch' | 'bearing' | 'duration'>;

const handler = () => ({ enable: vi.fn(), disable: vi.fn(), enableRotation: vi.fn(), disableRotation: vi.fn() });

/**
 * As much of a MapLibre map as the engine asks for. It draws nothing: it keeps its layers in order, has a terrain and
 * a camera that is wherever it was last sent, and says what the test tells it to say (`fire`).
 */
export class FakeMap {
  /** the map made last */
  static last: FakeMap;

  readonly card = fakeGl();
  /** its layers, bottom to top */
  layers: readonly Layer[];
  terrain: { getTerrainMesh: () => object } | null = null;
  private camera = { zoom: 6, pitch: 0, bearing: 0 };
  moving = false;
  /** whether the browser has taken the graphics context away */
  contextLost = false;
  ratio: number;
  painter = { maybeDrawDepth: vi.fn() };
  readonly style = { hasTransitions: () => false };
  readonly dragRotate = handler();
  readonly touchPitch = handler();
  readonly touchZoomRotate = handler();
  readonly keyboard = handler();
  /** everything the camera was asked for, in order; it is there at once */
  readonly moves: Move[] = [];
  readonly flyTo = vi.fn((to: Move) => this.move(to));
  readonly easeTo = vi.fn((to: Move) => this.move(to));
  readonly fitBounds = vi.fn((_bounds: unknown, to: Move) => this.move(to));
  readonly redraw = vi.fn();
  readonly triggerRepaint = vi.fn();
  readonly remove = vi.fn();
  readonly setPixelRatio = vi.fn((ratio: number) => {
    this.ratio = ratio;
  });
  readonly setLayoutProperty = vi.fn();
  readonly setPaintProperty = vi.fn();
  readonly setSky = vi.fn();
  readonly setMinZoom = vi.fn();
  private readonly sources = new Map<string, object>();
  private listeners: readonly { event: string; run: Listener; once: boolean }[] = [];
  private readonly canvas = {
    style: {} as Record<string, string>,
    clientWidth: 1443,
    setAttribute: vi.fn(),
    getContext: () => ({ isContextLost: () => this.contextLost, readPixels: vi.fn() }),
  };

  constructor(readonly options: maplibregl.MapOptions) {
    FakeMap.last = this;
    this.layers = [...(options.style as maplibregl.StyleSpecification).layers];
    this.ratio = options.pixelRatio ?? 1;
    this.stand(options);
  }

  // ---- events

  on(event: string, run: Listener): void {
    if (!this.listeners.some((l) => l.event === event && l.run === run)) this.listeners = [...this.listeners, { event, run, once: false }];
  }

  once(event: string, run: Listener): void {
    this.listeners = [...this.listeners, { event, run, once: true }];
  }

  off(event: string, run: Listener): void {
    this.listeners = this.listeners.filter((l) => l.event !== event || l.run !== run);
  }

  /** What the map says, to whoever listens at this moment. */
  fire(event: string, data: object = {}): void {
    const told = this.listeners.filter((l) => l.event === event);
    this.listeners = this.listeners.filter((l) => !l.once || l.event !== event);
    for (const { run } of told) run(data);
  }

  // ---- layers, sources and terrain

  addLayer(layer: Layer, before?: string): void {
    const at = before === undefined ? this.layers.length : this.layers.findIndex(({ id }) => id === before);
    if (at < 0) throw new Error(`There is no layer ${before}`);
    if (this.getLayer(layer.id)) throw new Error(`There is a layer ${layer.id} already`);
    this.layers = [...this.layers.slice(0, at), layer, ...this.layers.slice(at)];
    layer.onAdd?.(this as unknown as maplibregl.Map, this.card.gl);
  }

  removeLayer(id: string): void {
    const layer = this.getLayer(id);
    this.layers = this.layers.filter((l) => l !== layer);
    layer?.onRemove?.(this as unknown as maplibregl.Map, this.card.gl);
  }

  getLayer(id: string): Layer | undefined {
    return this.layers.find((l) => l.id === id);
  }

  getLayersOrder(): string[] {
    return this.layers.map(({ id }) => id);
  }

  addSource(id: string, spec: object): void {
    this.sources.set(id, { ...spec, setData: vi.fn() });
  }

  getSource(id: string): object | undefined {
    return this.sources.get(id);
  }

  setTerrain(spec: object | null): void {
    this.terrain = spec && { getTerrainMesh: () => ({}) };
    this.fire('terrain');
  }

  getTerrain(): object | null {
    return this.terrain;
  }

  /** The map has built its style anew: custom layers are gone, without a word to them, and the terrain is another. */
  rebuildStyle(): void {
    this.layers = this.layers.filter(({ type }) => type !== 'custom');
    this.painter = { maybeDrawDepth: vi.fn() };
    if (this.terrain) this.setTerrain({});
    this.fire('style.load');
  }

  // ---- camera and screen

  private move(to: Move): void {
    this.moves.push(to);
    this.stand(to);
  }

  /** Put the camera somewhere without a move. */
  stand({ zoom, pitch, bearing }: Pick<Move, 'zoom' | 'pitch' | 'bearing'>): void {
    this.camera = { zoom: zoom ?? this.camera.zoom, pitch: pitch ?? this.camera.pitch, bearing: bearing ?? this.camera.bearing };
  }

  isMoving(): boolean {
    return this.moving;
  }

  getZoom(): number {
    return this.camera.zoom;
  }

  getPitch(): number {
    return this.camera.pitch;
  }

  getBearing(): number {
    return this.camera.bearing;
  }

  getVerticalFieldOfView(): number {
    return 36.87;
  }

  cameraForBounds(): { zoom: number } {
    return { zoom: 6.4 };
  }

  getPixelRatio(): number {
    return this.ratio;
  }

  getCanvas(): FakeMap['canvas'] {
    return this.canvas;
  }

  getContainer(): { clientWidth: number; clientHeight: number } {
    return { clientWidth: 1443, clientHeight: 892 };
  }

  /** The screen is a map of its own: pixels are hundredths of a degree from 90° W, 20° N. */
  unproject({ x, y }: { x: number; y: number }): { lng: number; lat: number } {
    return { lng: x / 100 - 90, lat: 20 - y / 100 };
  }

  project([lng, lat]: [number, number]): { x: number; y: number } {
    return { x: (lng + 90) * 100, y: (20 - lat) * 100 };
  }
}
