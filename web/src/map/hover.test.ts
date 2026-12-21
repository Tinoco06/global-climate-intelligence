import { describe, expect, it, vi } from 'vitest';
import { HoverStore } from './hover';

const at = (dept: string, cell: number | null = null) => ({ dept, cell, side: 'left' as const });

describe('HoverStore', () => {
  it('announces a new target, and only then', () => {
    const s = new HoverStore();
    const changed = vi.fn();
    s.subscribe(changed);
    s.set(at('HN-CH', 4), { x: 1, y: 1 });
    s.set(at('HN-CH', 4), { x: 2, y: 1 });
    expect(changed).toHaveBeenCalledTimes(1);
    s.set(at('HN-CH', 5), { x: 3, y: 1 });
    s.set(null);
    s.set(null);
    expect(changed).toHaveBeenCalledTimes(3);
    expect(s.get()).toBeNull();
  });

  it('keeps one object per target, so subscribers do not render again without a change', () => {
    const s = new HoverStore();
    s.set(at('HN-VA'), { x: 0, y: 0 });
    const first = s.get();
    s.set(at('HN-VA'), { x: 9, y: 9 });
    expect(s.get()).toBe(first);
  });

  it('reports every move until the listener leaves', () => {
    const s = new HoverStore();
    const moved = vi.fn();
    const off = s.onMove(moved);
    s.set(at('HN-VA'), { x: 5, y: 6 });
    expect(moved).toHaveBeenCalledWith({ x: 5, y: 6 });
    off();
    s.set(at('HN-VA'), { x: 7, y: 8 });
    expect(moved).toHaveBeenCalledTimes(1);
    expect(s.position()).toEqual({ x: 7, y: 8 });
  });
});
