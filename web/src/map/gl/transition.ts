import { MAX_SLOTS } from './shaders';

/**
 * What one side of the map shows over time, as pure state advanced by a clock.
 *
 * Two rules keep the motion honest:
 *  - dates of the same dataset cross-fade in colour. Every intermediate frame mixes two published observations; no
 *    intermediate value is ever computed, labelled or readable;
 *  - two datasets are never on screen together: the first leaves completely before the second appears.
 */

export interface Slot {
  layer: number;
  weight: number;
}

export interface FieldView {
  field: string;
  layer: number;
}

export interface TransitionTiming {
  /** cross-fade between two dates of one dataset, ms */
  fade: number;
  /** departure of a dataset before another one appears, ms */
  out: number;
  /** arrival of a dataset, ms */
  in: number;
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

export class FieldTransition {
  private field: string | null = null;
  private slots: Slot[] = [];
  private target = 0;
  private from: number[] = [];
  private fadeStart = 0;
  private fadeMs = 0;

  private next: FieldView | null | undefined; // undefined: staying; null: leaving for good
  private presence = 0;
  private presenceFrom = 0;
  private presenceTo = 0;
  private presenceStart = 0;
  private presenceMs = 0;

  /** The view this side shows, or is on its way to show. */
  get goal(): FieldView | null {
    if (this.next !== undefined) return this.next;
    return this.field === null ? null : { field: this.field, layer: this.target };
  }

  show(view: FieldView | null, now: number, timing: TransitionTiming): void {
    const goal = this.goal;
    if (view === null ? goal === null : goal !== null && goal.field === view.field && goal.layer === view.layer) return;
    this.update(now);

    if (view !== null && this.field === view.field) {
      // Same dataset. If it was leaving, it comes back; either way its dates cross-fade.
      const returning = this.next !== undefined;
      this.next = undefined;
      this.fadeTo(view.layer, now, returning ? 0 : timing.fade);
      if (returning) this.moveTo(1, now, timing.in);
      return;
    }
    if (this.field === null || this.presence <= 0) {
      this.place(view, now, timing.in);
      return;
    }
    const alreadyLeaving = this.next !== undefined;
    this.next = view;
    this.inMs = timing.in;
    if (!alreadyLeaving) this.moveTo(0, now, timing.out);
    this.update(now);
  }

  private inMs = 0;

  private place(view: FieldView | null, now: number, ms: number): void {
    this.next = undefined;
    this.field = view?.field ?? null;
    this.target = view?.layer ?? 0;
    this.slots = view ? [{ layer: view.layer, weight: 1 }] : [];
    this.fadeMs = 0;
    this.presence = 0;
    this.moveTo(view ? 1 : 0, now, ms);
  }

  private fadeTo(layer: number, now: number, ms: number): void {
    if (!this.slots.some((s) => s.layer === layer)) {
      if (this.slots.length >= MAX_SLOTS) {
        // Scrubbing faster than the fade: drop the faintest date and hand its share to the strongest.
        const sorted = [...this.slots].sort((a, b) => a.weight - b.weight);
        const faint = sorted[0]!;
        const strong = sorted[sorted.length - 1]!;
        this.slots = this.slots.filter((s) => s !== faint).map((s) => (s === strong ? { ...s, weight: s.weight + faint.weight } : s));
      }
      this.slots = [...this.slots, { layer, weight: 0 }];
    }
    this.target = layer;
    this.from = this.slots.map((s) => s.weight);
    this.fadeStart = now;
    this.fadeMs = ms;
    this.update(now);
  }

  private moveTo(to: number, now: number, ms: number): void {
    this.presenceFrom = this.presence;
    this.presenceTo = to;
    this.presenceStart = now;
    this.presenceMs = ms * Math.abs(to - this.presence);
    if (this.presenceMs <= 0) this.presence = to;
  }

  /** Advance to `now`. Returns true while something is still moving. */
  update(now: number): boolean {
    let moving = false;
    if (this.slots.length > 1) {
      const t = this.fadeMs > 0 ? clamp01((now - this.fadeStart) / this.fadeMs) : 1;
      const e = smooth(t);
      if (t >= 1) this.slots = [{ layer: this.target, weight: 1 }];
      else {
        this.slots = this.slots.map((s, i) => ({ layer: s.layer, weight: (this.from[i] ?? 0) * (1 - e) + (s.layer === this.target ? e : 0) }));
        moving = true;
      }
    }
    if (this.presence !== this.presenceTo) {
      const t = this.presenceMs > 0 ? clamp01((now - this.presenceStart) / this.presenceMs) : 1;
      this.presence = t >= 1 ? this.presenceTo : this.presenceFrom + (this.presenceTo - this.presenceFrom) * smooth(t);
      moving = moving || t < 1;
    }
    if (this.next !== undefined && this.presence <= 0) {
      const next = this.next;
      this.place(next, now, this.inMs);
      moving = moving || next !== null;
    }
    return moving;
  }

  /** What to draw now: one dataset, up to three of its dates with weights adding to 1, and its visibility. */
  state(): { field: string | null; slots: readonly Slot[]; presence: number } {
    return { field: this.field, slots: this.slots, presence: this.presence };
  }
}

/** A number that eases to its target. */
export class Eased {
  private from: number;
  private to: number;
  private start = 0;
  private ms = 0;
  value: number;

  constructor(initial: number) {
    this.value = this.from = this.to = initial;
  }

  set(to: number, now: number, ms: number): void {
    if (to === this.to) return;
    this.update(now);
    this.from = this.value;
    this.to = to;
    this.start = now;
    this.ms = ms;
    if (ms <= 0) this.value = to;
  }

  update(now: number): boolean {
    if (this.value === this.to) return false;
    const t = this.ms > 0 ? clamp01((now - this.start) / this.ms) : 1;
    this.value = t >= 1 ? this.to : this.from + (this.to - this.from) * smooth(t);
    return t < 1;
  }

  /** End the motion at once, on the target it was going to. */
  finish(): void {
    this.from = this.to;
    this.value = this.to;
  }
}
