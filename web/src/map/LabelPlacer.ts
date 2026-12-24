import type * as maplibregl from 'maplibre-gl';
import { placeLabels, type LabelBox, type Position } from '../domain/labels';
import { findSpot, fits, type Rect, type Size } from './labelLayout';
import type { Ink } from './labelText';
import type { PlaceName } from './placeNames';
import type { Side } from './types';

export interface DeptName {
  id: string;
  at: Position;
  /** larger departments keep their name when two collide */
  area: number;
}

export interface LabelRules {
  departments: readonly DeptName[];
  places: readonly PlaceName[];
  /** departments in focus: their name is always shown while in view */
  forced: ReadonlySet<string>;
  /** text colour of each department's name over the data of each side */
  inks: ReadonlyMap<string, Readonly<Record<Side, Ink>>>;
  /** compare divider, 0–1 of the width; null for a single pane */
  divider: number | null;
}

const PAD = 3;
/** A hidden name needs this much more room to come back, so names do not blink while the map moves. */
const RETURN_ROOM = 8;
/** How often the chrome is measured again while the map moves, ms. */
const MEASURE_EVERY = 250;
/** From this zoom on, names are drawn larger. */
const NEAR_ZOOM = 7.7;
const CHROME = '[data-obstruct], [data-avoid]';

/** What was last written to a name's element: only changes are written again. */
interface Written {
  hidden: boolean;
  transform: string;
  ink: Ink | null;
}

/**
 * Keeps the names in place while the map moves, writing straight to their elements: no React render per frame. A
 * camera move is followed in the map's own frame, so the names never trail the drawing. What moves is the bare box
 * around each name: the browser would work out the whole style of the name again, in every frame.
 */
export class LabelPlacer {
  private readonly elements = new Map<string, HTMLElement>();
  private readonly sizes = new Map<string, Size>();
  private readonly spots = new Map<string, number | null>();
  private readonly written = new Map<string, Written>();
  private shown: ReadonlySet<string> = new Set();
  private avoid: Rect[] = [];
  /** the map's box on the page, read with the chrome: reading it every frame would force a layout */
  private box: DOMRect | null = null;
  private measured = -Infinity;
  private near = false;
  private frame = 0;
  private readonly chrome = new ResizeObserver(() => this.remeasure());

  constructor(
    private readonly map: maplibregl.Map,
    private readonly root: HTMLElement,
    private rules: LabelRules,
  ) {
    for (const el of root.querySelectorAll<HTMLElement>('[data-name]')) this.elements.set(el.dataset.name ?? '', el);
    for (const el of document.querySelectorAll(CHROME)) this.chrome.observe(el);
    map.on('move', this.layout);
    map.on('moveend', this.remeasure);
    map.on('resize', this.remeasure);
    this.schedule();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.chrome.disconnect();
    this.map.off('move', this.layout);
    this.map.off('moveend', this.remeasure);
    this.map.off('resize', this.remeasure);
  }

  setRules(rules: LabelRules): void {
    this.rules = rules;
    this.sizes.clear(); // a name in focus is drawn larger
    this.schedule();
  }

  setDivider(divider: number | null): void {
    this.rules = { ...this.rules, divider };
    this.schedule();
  }

  private readonly schedule = (): void => {
    if (!this.frame) this.frame = requestAnimationFrame(this.layout);
  };

  private readonly remeasure = (): void => {
    this.measured = -Infinity;
    this.schedule();
  };

  // ---- one layout: read everything, decide, then write

  private readonly layout = (): void => {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const box = this.readChrome();
    const frame: Size = [box.width, box.height];
    this.readScale();
    const boxes = this.departmentBoxes(frame);
    const shown = placeLabels(boxes, PAD);
    const places = this.placeSpots(frame, boxes.filter((b) => shown.has(b.id)));
    this.shown = new Set([...shown, ...places.keys()]);
    for (const d of this.rules.departments) this.write(d.id, shown.has(d.id) ? this.map.project(d.at) : null, frame[0]);
    for (const p of this.rules.places) this.write(p.id, places.get(p.id) ?? null, frame[0]);
  };

  private readScale(): void {
    const near = this.map.getZoom() >= NEAR_ZOOM;
    if (near === this.near) return;
    this.near = near;
    this.root.toggleAttribute('data-near', near);
    this.sizes.clear();
  }

  /** The map's box; with the chrome over it, measured again at most every MEASURE_EVERY ms. */
  private readChrome(): DOMRect {
    const now = performance.now();
    if (this.box && now - this.measured < MEASURE_EVERY) return this.box;
    this.measured = now;
    const box = this.map.getContainer().getBoundingClientRect();
    this.box = box;
    this.avoid = [...document.querySelectorAll<HTMLElement>(CHROME)]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ l: r.left - box.left, t: r.top - box.top, r: r.right - box.left, b: r.bottom - box.top }));
    return box;
  }

  private sizeOf(id: string): Size {
    let size = this.sizes.get(id);
    if (!size) {
      const el = this.elements.get(id);
      size = [el?.offsetWidth ?? 0, el?.offsetHeight ?? 0];
      this.sizes.set(id, size);
    }
    return size;
  }

  private departmentBoxes(frame: Size): LabelBox[] {
    const focused = document.activeElement?.getAttribute('data-name');
    return this.rules.departments.flatMap((d) => {
      const [w, h] = this.sizeOf(d.id);
      const p = this.map.project(d.at);
      if (!w || !fits(p, [w, h], frame, this.avoid)) return [];
      const room = this.shown.has(d.id) ? 0 : RETURN_ROOM;
      const force = this.rules.forced.has(d.id) || d.id === focused;
      return [{ id: d.id, x: p.x, y: p.y, w: w + room, h: h + room / 2, priority: d.area, force }];
    });
  }

  private placeSpots(frame: Size, placed: readonly LabelBox[]): Map<string, { x: number; y: number }> {
    const zoom = this.map.getZoom();
    const out = new Map<string, { x: number; y: number }>();
    const taken = [...placed];
    for (const p of this.rules.places) {
      if (zoom < p.from || zoom >= p.to) continue;
      const size = this.sizeOf(p.id);
      const spots = p.at.map((at) => this.map.project(at));
      const i = findSpot(spots, size, frame, this.avoid, taken, this.spots.get(p.id) ?? null);
      this.spots.set(p.id, i);
      const spot = i === null ? undefined : spots[i];
      if (!spot) continue;
      out.set(p.id, spot);
      taken.push({ id: p.id, x: spot.x, y: spot.y, w: size[0], h: size[1], priority: 0 });
    }
    return out;
  }

  private write(id: string, p: { x: number; y: number } | null, width: number): void {
    const el = this.elements.get(id);
    if (!el) return;
    const was = this.written.get(id);
    const hidden = !p;
    if (was?.hidden !== hidden) this.setHidden(el, hidden);
    if (!p) {
      this.written.set(id, { hidden, transform: was?.transform ?? '', ink: was?.ink ?? null });
      return;
    }
    const [w, h] = this.sizeOf(id);
    // fractions of a pixel while moving, whole pixels at rest: smooth motion, then sharp text
    const at = this.map.isMoving() ? (v: number) => v.toFixed(2) : (v: number) => String(Math.round(v));
    const transform = `translate3d(${at(p.x - w / 2)}px, ${at(p.y - h / 2)}px, 0)`;
    if (was?.transform !== transform && el.parentElement) el.parentElement.style.transform = transform;
    const inks = this.rules.inks.get(id);
    const { divider } = this.rules;
    const ink = inks ? inks[divider !== null && p.x > divider * width ? 'right' : 'left'] : null;
    if (ink && was?.ink !== ink) el.dataset.ink = ink;
    this.written.set(id, { hidden, transform, ink });
  }

  private setHidden(el: HTMLElement, hidden: boolean): void {
    el.toggleAttribute('data-hidden', hidden);
    if (!(el instanceof HTMLButtonElement)) return;
    el.tabIndex = hidden ? -1 : 0;
    if (hidden) el.setAttribute('aria-hidden', 'true');
    else el.removeAttribute('aria-hidden');
  }
}
