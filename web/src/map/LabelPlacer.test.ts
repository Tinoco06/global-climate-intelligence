import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { LabelPlacer, type LabelRules } from './LabelPlacer';

/** An element as the placer uses it; `writes` counts what makes the browser work out its style again. */
class FakeElement {
  writes = 0;
  readonly attributes = new Map<string, string>();
  readonly style: { transform: string };
  readonly dataset: Record<string, string>;
  constructor(
    name: string | null,
    readonly parentElement: FakeElement | null,
    readonly offsetWidth = 40,
    readonly offsetHeight = 12,
  ) {
    const count = () => this.writes++;
    this.style = new Proxy({ transform: '' }, { set: (o, k, v) => (count(), Reflect.set(o, k, v)) });
    this.dataset = new Proxy<Record<string, string>>(name === null ? {} : { name }, { set: (o, k, v) => (count(), Reflect.set(o, k, v)) });
  }
  toggleAttribute(name: string, on: boolean): void {
    this.writes++;
    if (on) this.attributes.set(name, '');
    else this.attributes.delete(name);
  }
}

const rules: LabelRules = {
  departments: [
    { id: 'HN-OL', at: [0, 0], area: 24000 },
    { id: 'HN-CH', at: [2, 0], area: 4300 },
  ],
  places: [],
  forced: new Set(),
  inks: new Map(),
  divider: null,
};

const setup = () => {
  const boxes = rules.departments.map(() => new FakeElement(null, null));
  const names = rules.departments.map(({ id }, i) => new FakeElement(id, boxes[i]!));
  const listeners = new Map<string, () => void>();
  const camera = { x: 300, moving: false };
  const map = {
    on: (type: string, run: () => void) => listeners.set(type, run),
    off: (type: string) => listeners.delete(type),
    getZoom: () => 7,
    isMoving: () => camera.moving,
    project: ([lon]: [number, number]) => ({ x: camera.x + lon * 60, y: 200 }),
    getContainer: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 600 }) }),
  };
  const root = { querySelectorAll: () => names, toggleAttribute: () => undefined };
  const placer = new LabelPlacer(map as unknown as maplibregl.Map, root as unknown as HTMLElement, rules);
  const move = (x: number) => {
    Object.assign(camera, { x, moving: true });
    listeners.get('move')?.();
  };
  return { placer, boxes, names, move };
};

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} });
  vi.stubGlobal('HTMLButtonElement', class {});
  vi.stubGlobal('document', { querySelectorAll: () => [], activeElement: null });
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => (run(), 1));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('names over the map', () => {
  it('puts each name where its place is on screen, centred', () => {
    const { boxes } = setup();
    expect(boxes.map((b) => b.style.transform)).toEqual(['translate3d(280px, 194px, 0)', 'translate3d(400px, 194px, 0)']);
  });

  it('follows the map by moving the box around a name, and leaves the name itself alone', () => {
    const { boxes, names, move } = setup();
    const before = names.map((n) => n.writes);
    move(310.25);
    move(311.5);
    expect(boxes[0]!.style.transform).toBe('translate3d(291.50px, 194.00px, 0)');
    expect(names.map((n) => n.writes)).toEqual(before);
  });

  it('hides a name that leaves the screen, and touches neither it nor its box while it is away', () => {
    const { boxes, names, move } = setup();
    move(-400);
    expect(names[0]!.attributes.has('data-hidden')).toBe(true);
    const before = [names[0]!.writes, boxes[0]!.writes];
    move(-420);
    expect([names[0]!.writes, boxes[0]!.writes]).toEqual(before);
  });
});
