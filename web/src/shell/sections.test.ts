import { describe, expect, it } from 'vitest';
import { VIEW_IDS } from '../state';
import { MONITOR_TABS, NAV_SECTIONS, PRIMARY_SECTIONS, isMonitorView, rememberTab, rovingIndex, sectionOf, viewOnEnter } from './sections';

describe('sections of the rail', () => {
  it('lists the four primary sections in the owner’s order, then sources and method apart', () => {
    expect(PRIMARY_SECTIONS).toEqual(['explore', 'monitor', 'outlook', 'intelligence']);
    expect(NAV_SECTIONS).toEqual(['explore', 'monitor', 'outlook', 'intelligence', 'sources']);
  });

  it('holds climate risks, the Dry Corridor, the source comparison and the history as the tabs of monitoring', () => {
    expect(MONITOR_TABS).toEqual(['risks', 'territory', 'compare', 'history']);
    for (const v of MONITOR_TABS) {
      expect(isMonitorView(v)).toBe(true);
      expect(sectionOf(v)).toBe('monitor');
    }
  });

  it('keeps every view id and places each in exactly one section', () => {
    expect(VIEW_IDS.map(sectionOf)).toEqual(['explore', 'monitor', 'monitor', 'monitor', 'monitor', 'outlook', 'intelligence', 'sources']);
    expect(VIEW_IDS.filter(isMonitorView)).toEqual(['risks', 'territory', 'compare', 'history']);
  });
});

describe('entering a section', () => {
  it('opens a section on its own view', () => {
    expect(viewOnEnter('risks', 'explore', 'risks')).toBe('explore');
    expect(viewOnEnter('explore', 'outlook', 'risks')).toBe('outlook');
    expect(viewOnEnter('compare', 'intelligence', 'compare')).toBe('intelligence');
    expect(viewOnEnter('explore', 'sources', 'risks')).toBe('sources');
  });

  it('reopens monitoring on the tab used last', () => {
    expect(viewOnEnter('explore', 'monitor', 'risks')).toBe('risks');
    expect(viewOnEnter('outlook', 'monitor', 'compare')).toBe('compare');
  });

  it('never re-enters the Dry Corridor by itself: that tab is also a scope, so monitoring reopens on climate risks', () => {
    expect(viewOnEnter('explore', 'monitor', 'territory')).toBe('risks');
  });

  it('leaves the view alone when its section is chosen again', () => {
    expect(viewOnEnter('territory', 'monitor', 'territory')).toBe('territory');
    expect(viewOnEnter('compare', 'monitor', 'risks')).toBe('compare');
    expect(viewOnEnter('explore', 'explore', 'risks')).toBe('explore');
  });

  it('remembers the last monitoring tab shown, and nothing else', () => {
    expect(rememberTab('risks', 'territory')).toBe('territory');
    expect(rememberTab('territory', 'compare')).toBe('compare');
    expect(rememberTab('compare', 'outlook')).toBe('compare');
    expect(rememberTab('compare', 'explore')).toBe('compare');
    expect(rememberTab('risks', 'history')).toBe('history');
    expect(viewOnEnter('explore', 'monitor', 'history')).toBe('history');
  });
});

describe('roving focus between items', () => {
  it('moves along the axis of the list and wraps at both ends', () => {
    expect(rovingIndex(0, 5, 'ArrowDown', 'vertical')).toBe(1);
    expect(rovingIndex(4, 5, 'ArrowDown', 'vertical')).toBe(0);
    expect(rovingIndex(0, 5, 'ArrowUp', 'vertical')).toBe(4);
    expect(rovingIndex(1, 3, 'ArrowRight', 'horizontal')).toBe(2);
    expect(rovingIndex(0, 3, 'ArrowLeft', 'horizontal')).toBe(2);
  });

  it('goes to the first or the last item with Home and End', () => {
    expect(rovingIndex(2, 5, 'Home', 'vertical')).toBe(0);
    expect(rovingIndex(2, 5, 'End', 'horizontal')).toBe(4);
  });

  it('ignores the keys of the other axis and every other key', () => {
    expect(rovingIndex(1, 5, 'ArrowRight', 'vertical')).toBeNull();
    expect(rovingIndex(1, 3, 'ArrowDown', 'horizontal')).toBeNull();
    expect(rovingIndex(1, 3, 'Enter', 'horizontal')).toBeNull();
  });

  it('starts from the first item when none is current, and does nothing in an empty list', () => {
    expect(rovingIndex(-1, 3, 'ArrowRight', 'horizontal')).toBe(0);
    expect(rovingIndex(0, 0, 'ArrowRight', 'horizontal')).toBeNull();
  });
});
