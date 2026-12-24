import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

type Report = (entries: { target: Element; isIntersecting: boolean }[]) => void;

/** An observer like the browser's, told by the test what is in view. */
function fakeObserver() {
  const made: { report: Report; targets: Set<Element> }[] = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      readonly targets = new Set<Element>();
      constructor(report: Report) {
        made.push({ report, targets: this.targets });
      }
      observe(el: Element): void {
        this.targets.add(el);
      }
      unobserve(el: Element): void {
        this.targets.delete(el);
      }
    },
  );
  return made;
}

/** As much of an element as the mark needs. */
function element(): Element {
  const marks = new Set<string>();
  const el = {
    toggleAttribute: (name: string, on: boolean) => (on ? marks.add(name) : marks.delete(name), on),
    hasAttribute: (name: string) => marks.has(name),
  };
  return el as unknown as Element;
}

/** The module anew, so that every test starts without an observer. */
const load = async () => {
  vi.resetModules();
  return import('./unseen');
};

afterEach(() => vi.unstubAllGlobals());

describe('markUnseen', () => {
  it('marks an element while it is out of view, and no longer', async () => {
    const made = fakeObserver();
    const { isUnseen, markUnseen } = await load();
    const el = element();
    markUnseen(el);
    expect(isUnseen(el)).toBe(false);
    made[0]?.report([{ target: el, isIntersecting: false }]);
    expect(isUnseen(el)).toBe(true);
    made[0]?.report([{ target: el, isIntersecting: true }]);
    expect(isUnseen(el)).toBe(false);
  });

  it('watches everything with one observer, and lets go of an element that leaves the page', async () => {
    const made = fakeObserver();
    const { markUnseen } = await load();
    const [a, b] = [element(), element()];
    const leave = markUnseen(a);
    markUnseen(b);
    expect(made).toHaveLength(1);
    leave?.();
    expect([...(made[0]?.targets ?? [])]).toEqual([b]);
  });

  it('has nothing to do without an element', async () => {
    const made = fakeObserver();
    const { isUnseen, markUnseen } = await load();
    expect(markUnseen(null)).toBeUndefined();
    expect(made).toHaveLength(0);
    expect(isUnseen(null)).toBe(false);
  });
});

describe('the charts', () => {
  const css = readFileSync(new URL('../styles/charts.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: (m[1] ?? '').trim(), body: m[2] ?? '' }));
  const still = rules.find((r) => r.selector.startsWith('[data-unseen]'));
  // these run on the page's own thread, frame by frame, and so take time from the map; the rest goes to the compositor
  const costly = /transition:[^;]*\b(width|flex-grow)\b|animation:\s*(seg-in|bar-grow|chart-reveal|chart-fade)\b/;
  const moving = [...new Set(rules.filter((r) => costly.test(r.body)).flatMap((r) => r.selector.split(',').map((s) => s.trim())))];

  it('do not move while nobody sees them', () => {
    expect(moving.length).toBeGreaterThan(5);
    for (const selector of moving) expect(still?.selector, selector).toContain(selector);
    expect(still?.body).toMatch(/transition-duration:\s*0s/);
  });

  it('do not let the mark of the selected date glide where nobody sees it', () => {
    for (const selector of ['.chart-sel > *', '.heat-selcol']) expect(still?.selector, selector).toContain(selector);
  });

  it('end their entrance out of view instead of dropping it, so that it does not play on scrolling to them', () => {
    expect(still?.body).toMatch(/animation-duration:\s*0s/);
    expect(still?.body).toMatch(/animation-delay:\s*0s/);
    expect(still?.body).not.toMatch(/animation(-name)?:\s*none/);
  });

  it('carry the mark, every one that moves', () => {
    const dir = new URL('../charts/', import.meta.url);
    const charts = readdirSync(dir).filter((f) => f.endsWith('.tsx'));
    const sources = charts.map((file) => ({ file, source: readFileSync(new URL(file, dir), 'utf8') }));
    const movers = sources.filter(({ source }) => moving.some((cls) => new RegExp(`["' ]${cls.slice(1)}["' ]`).test(source)));
    expect(movers.length).toBeGreaterThan(5);
    for (const { file, source } of movers) expect(source, file).toContain('ref={markUnseen}');
  });
});
