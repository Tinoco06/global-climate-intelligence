import { describe, expect, it, vi } from 'vitest';
import { recent } from './recent';

describe('recent', () => {
  it('makes a result once, also for those who ask while it is under way', async () => {
    const make = vi.fn(async (key: string) => `made ${key}`);
    const get = recent(4, make);
    expect(await Promise.all([get('a'), get('a')])).toEqual(['made a', 'made a']);
    expect(await get('a')).toBe('made a');
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('forgets the result nobody has asked for the longest', async () => {
    const make = vi.fn(async (key: string) => key);
    const get = recent(2, make);
    await get('a');
    await get('b');
    await get('a'); // used again: b is now the oldest
    await get('c');
    make.mockClear();
    await get('a');
    expect(make).not.toHaveBeenCalled();
    await get('b');
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('does not keep a failure: the next one who asks tries again', async () => {
    const make = vi.fn(async () => 'fine').mockRejectedValueOnce(new Error('no network'));
    const get = recent(2, make);
    await expect(get('a')).rejects.toThrow('no network');
    expect(await get('a')).toBe('fine');
  });

  it('stops the work once all who asked have given up, not before, and starts anew for the next one', async () => {
    const works: AbortSignal[] = [];
    const get = recent(2, (_key, signal) => {
      works.push(signal);
      return new Promise<string>((_, reject) => signal.addEventListener('abort', () => reject(new Error('stopped'))));
    });
    const [a, b] = [new AbortController(), new AbortController()];
    const answers = Promise.allSettled([get('x', a.signal), get('x', b.signal)]);
    a.abort();
    expect(works.map((s) => s.aborted)).toEqual([false]);
    b.abort();
    expect(works.map((s) => s.aborted)).toEqual([true]);
    void get('x');
    expect(works.map((s) => s.aborted)).toEqual([true, false]);
    expect((await answers).map((r) => r.status)).toEqual(['rejected', 'rejected']);
  });

  it('keeps what is finished, also when those who asked for it give up afterwards', async () => {
    const make = vi.fn(async (key: string) => key);
    const get = recent(2, make);
    const asker = new AbortController();
    await get('a', asker.signal);
    asker.abort();
    await get('a');
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('does nothing for one who had given up before asking', async () => {
    const make = vi.fn(async (key: string) => key);
    await expect(recent(2, make)('a', AbortSignal.abort())).rejects.toThrow('aborted');
    expect(make).not.toHaveBeenCalled();
  });
});
