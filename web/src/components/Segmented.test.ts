import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Segmented, nextIndex } from './ui';

describe('nextIndex (arrow keys in a radio group)', () => {
  it('moves and wraps over every option when none is disabled', () => {
    const free = [false, false, false];
    expect(nextIndex('ArrowRight', 0, free)).toBe(1);
    expect(nextIndex('ArrowRight', 2, free)).toBe(0);
    expect(nextIndex('ArrowLeft', 0, free)).toBe(2);
    expect(nextIndex('Home', 2, free)).toBe(0);
    expect(nextIndex('End', 0, free)).toBe(2);
    expect(nextIndex('a', 0, free)).toBeNull();
  });

  it('skips a disabled option and never lands on one', () => {
    const d = [false, true, false];
    expect(nextIndex('ArrowRight', 0, d)).toBe(2);
    expect(nextIndex('ArrowLeft', 2, d)).toBe(0);
    expect(nextIndex('ArrowDown', 2, d)).toBe(0);
    const first = [true, false, false];
    expect(nextIndex('Home', 2, first)).toBe(1);
    const last = [false, false, true];
    expect(nextIndex('End', 0, last)).toBe(1);
  });

  it('has nowhere to go when every option is disabled', () => {
    expect(nextIndex('ArrowRight', 0, [true, true])).toBeNull();
  });
});

describe('Segmented with a disabled option', () => {
  const html = (value: string) =>
    renderToStaticMarkup(
      createElement(Segmented<string>, {
        label: 'Fuente',
        value,
        onChange: () => {},
        options: [
          { value: 'a', label: 'A', disabled: true, title: 'sin datos' },
          { value: 'b', label: 'B' },
          { value: 'c', label: 'C' },
        ],
      }),
    );

  it('renders it as a disabled button with its reason, and keeps the others enabled', () => {
    const buttons = html('b').match(/<button[\s\S]*?<\/button>/g) ?? [];
    expect(buttons[0]).toContain('disabled=""');
    expect(buttons[0]).toContain('title="sin datos"');
    expect(buttons[1]).not.toContain('disabled');
    expect(buttons[2]).not.toContain('disabled');
  });

  it('keeps one tab stop: the checked option, or the first enabled one when the checked option is disabled', () => {
    const tabs = (value: string) => (html(value).match(/<button[\s\S]*?<\/button>/g) ?? []).map((b) => b.includes('tabindex="0"'));
    expect(tabs('c')).toEqual([false, false, true]);
    expect(tabs('a')).toEqual([false, true, false]);
  });
});
