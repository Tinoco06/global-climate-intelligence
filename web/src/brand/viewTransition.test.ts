import { describe, expect, it } from 'vitest';
import { swapWithTransition } from './viewTransition';

describe('swapWithTransition (ADR-0022 §2)', () => {
  it('runs the update inside a view transition when the browser has one', () => {
    const calls: string[] = [];
    const doc = {
      startViewTransition(cb: () => void) {
        calls.push('start');
        cb();
        return { ready: Promise.resolve() };
      },
    };
    swapWithTransition(doc, () => calls.push('update'));
    expect(calls).toEqual(['start', 'update']);
  });
  it('calls startViewTransition on the document itself', () => {
    const doc = {
      tag: 'doc',
      startViewTransition(this: { tag: string }, cb: () => void) {
        expect(this.tag).toBe('doc');
        cb();
        return {};
      },
    };
    swapWithTransition(doc, () => undefined);
  });
  it('runs the update at once without View Transitions', () => {
    let ran = 0;
    swapWithTransition({}, () => (ran += 1));
    swapWithTransition(undefined, () => (ran += 1));
    expect(ran).toBe(2);
  });
  it('a skipped transition leaves no unhandled rejection', async () => {
    let ran = false;
    const doc = {
      startViewTransition(cb: () => void) {
        cb();
        return { ready: Promise.reject(new DOMException('Transition was skipped', 'AbortError')) };
      },
    };
    swapWithTransition(doc, () => (ran = true));
    await new Promise((r) => setTimeout(r, 0));
    expect(ran).toBe(true);
  });
});
