/**
 * The sections of the rail (owner decision of 2026-12-17): Panorama, Monitoring, Outlook and Intelligence, with
 * Sources and method apart at the foot of the rail. Monitoring holds four views as tabs. Sections group the views;
 * the view ids themselves are unchanged, so nothing that names a view has to change.
 */
import type { ViewId } from '../state';

export type SectionId = 'explore' | 'monitor' | 'outlook' | 'intelligence' | 'sources';
export type MonitorView = 'risks' | 'territory' | 'compare' | 'history';

export const PRIMARY_SECTIONS: readonly SectionId[] = ['explore', 'monitor', 'outlook', 'intelligence'];
export const NAV_SECTIONS: readonly SectionId[] = [...PRIMARY_SECTIONS, 'sources'];
/** The views Monitoring holds, in tab order. */
export const MONITOR_TABS: readonly MonitorView[] = ['risks', 'territory', 'compare', 'history'];

export function isMonitorView(view: ViewId): view is MonitorView {
  return (MONITOR_TABS as readonly ViewId[]).includes(view);
}

/** The section a view belongs to: the Monitoring tabs to Monitoring, every other view to the section of its name. */
export function sectionOf(view: ViewId): SectionId {
  return isMonitorView(view) ? 'monitor' : view;
}

/**
 * The view shown on choosing a section. Choosing the current section changes nothing. Monitoring reopens on its last
 * tab, except the Dry Corridor: that tab is also a scope, and coming back to a section never changes the scope by
 * itself, so Monitoring then reopens on climate risks.
 */
export function viewOnEnter(current: ViewId, section: SectionId, lastTab: MonitorView): ViewId {
  if (sectionOf(current) === section) return current;
  if (section !== 'monitor') return section;
  return lastTab === 'territory' ? 'risks' : lastTab;
}

/** The Monitoring tab to remember after showing `view`: that view when it is a tab, otherwise the one before. */
export function rememberTab(last: MonitorView, view: ViewId): MonitorView {
  return isMonitorView(view) ? view : last;
}

const STEP_KEYS = {
  vertical: { prev: 'ArrowUp', next: 'ArrowDown' },
  horizontal: { prev: 'ArrowLeft', next: 'ArrowRight' },
} as const;

/**
 * Roving focus in a list of `count` items: the index a key moves to from `index`, wrapping at both ends, or null for
 * a key the list does not handle. Arrow keys follow the list's own axis; Home and End go to the first and last item.
 */
export function rovingIndex(index: number, count: number, key: string, axis: 'vertical' | 'horizontal'): number | null {
  if (count <= 0) return null;
  const { prev, next } = STEP_KEYS[axis];
  if (key === next) return (index + 1 + count) % count;
  if (key === prev) return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
