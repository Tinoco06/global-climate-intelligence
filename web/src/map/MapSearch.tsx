import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactElement, type RefObject } from 'react';
import type { CatalogRegion } from '../types';
import { Icon } from '../components/Icon';
import { useDismiss } from '../hooks/useDismiss';
import { useT } from '../i18n';
import { parseCoordinates, searchRegions, type Coordinates } from './search';
import { useToolPopover } from './useToolPopover';

interface Props {
  regions: readonly CatalogRegion[];
  region: string;
  onRegion: (id: string) => void;
  /** go to a position; false when it is outside Honduras */
  onCoordinates: (at: Coordinates) => boolean;
}

interface SearchState {
  open: boolean;
  text: string;
  active: number;
  outside: boolean;
  found: CatalogRegion[];
  coordinates: Coordinates | null;
  /** the places offered: none while the text reads as coordinates */
  options: CatalogRegion[];
  toggle: () => void;
  close: () => void;
  choose: (r: CatalogRegion | undefined) => void;
  type: (text: string) => void;
  point: (i: number) => void;
  onKey: (e: KeyboardEvent<HTMLInputElement>) => void;
}

/** Results enter one after the other, this far apart, ms; past the first few they enter together. */
const STAGGER_MS = 22;
const STAGGERED = 8;

/** What the search holds and does: the text, the option in focus, and the answer when a position is outside Honduras. */
function useMapSearch({ regions, onRegion, onCoordinates }: Props, opener: RefObject<HTMLButtonElement | null>, list: RefObject<HTMLUListElement | null>): SearchState {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [outside, setOutside] = useState(false);
  const found = useMemo(() => searchRegions(regions, text), [regions, text]);
  const coordinates = useMemo(() => parseCoordinates(text), [text]);
  const close = () => {
    setOpen(false);
    setText('');
    setActive(0);
    setOutside(false);
  };
  const finish = () => {
    close();
    opener.current?.focus();
  };
  const choose = (r: CatalogRegion | undefined) => {
    if (!r) return;
    onRegion(r.id);
    finish();
  };
  const go = () => {
    if (!coordinates) return choose(found[active]);
    if (!onCoordinates(coordinates)) return setOutside(true);
    finish();
  };
  const move = (to: number) => {
    const i = Math.min(found.length - 1, Math.max(0, to));
    setActive(i);
    list.current?.children[i]?.scrollIntoView({ block: 'nearest' });
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') move(active + 1);
    else if (e.key === 'ArrowUp') move(active - 1);
    else if (e.key === 'Enter') go();
    else return;
    e.preventDefault();
  };
  const type = (value: string) => {
    setText(value);
    setActive(0);
    setOutside(false);
  };
  const toggle = () => (open ? close() : setOpen(true));
  return { open, text, active, outside, found, coordinates, options: coordinates ? [] : found, toggle, close, choose, type, point: setActive, onKey };
}

/**
 * Finds a place on the map: Honduras, any of its 18 departments, or a pair of decimal coordinates. An editable
 * combobox with a list: arrows move, Enter chooses, Escape closes.
 */
export function MapSearch(props: Props): ReactElement {
  const t = useT();
  const uid = useId().replace(/:/g, '');
  const wrap = useRef<HTMLDivElement | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLUListElement | null>(null);
  const pop = useRef<HTMLDivElement | null>(null);
  const s = useMapSearch(props, opener, list);
  useDismiss(s.open, wrap, opener, s.close);
  useToolPopover(pop, wrap, s.open);
  return (
    <div className="maptools-group" data-magnetic="on" ref={wrap}>
      <button
        ref={opener}
        type="button"
        className="icon-btn maptool"
        data-magnetic="off"
        aria-label={t.map.search}
        title={t.map.search}
        aria-expanded={s.open}
        aria-controls={`search-${uid}`}
        onClick={s.toggle}
      >
        <Icon name="search" />
      </button>
      {s.open && (
        <div ref={pop} popover="manual" className="mappop mapsearch" id={`search-${uid}`}>
          <SearchField uid={uid} s={s} />
          <SearchResults uid={uid} s={s} region={props.region} list={list} />
          <p className="mapsearch-note" role="status">
            {s.outside ? t.map.searchOutside : s.coordinates ? t.map.searchGo : s.found.length === 0 ? t.map.searchNone : t.map.searchHint}
          </p>
        </div>
      )}
    </div>
  );
}

/** The text field, a pill with the magnifier inside: it takes the focus as soon as the search opens. */
function SearchField({ uid, s }: { uid: string; s: SearchState }) {
  const t = useT();
  const current = s.options[s.active];
  return (
    <div className="mapsearch-field">
      <Icon name="search" className="icon icon-sm mapsearch-glass" />
      <input
        type="text"
        className="mapsearch-input"
        role="combobox"
        aria-label={t.map.search}
        aria-expanded={s.options.length > 0}
        aria-controls={`search-list-${uid}`}
        aria-activedescendant={current ? `search-${uid}-${current.id}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        autoFocus
        placeholder={t.map.searchPlaceholder}
        value={s.text}
        onChange={(e) => s.type(e.target.value)}
        onKeyDown={s.onKey}
      />
    </div>
  );
}

/** The places that match, best first. A new result fades in; the one in focus carries the accent. */
function SearchResults({ uid, s, region, list }: { uid: string; s: SearchState; region: string; list: RefObject<HTMLUListElement | null> }) {
  const t = useT();
  return (
    <ul className="mapsearch-list" id={`search-list-${uid}`} role="listbox" aria-label={t.scope.listAria} ref={list}>
      {s.options.map((r, i) => (
        <li
          key={r.id}
          id={`search-${uid}-${r.id}`}
          role="option"
          aria-selected={i === s.active}
          className={i === s.active ? 'mapsearch-item is-active' : 'mapsearch-item'}
          style={{ '--enter': `${Math.min(i, STAGGERED) * STAGGER_MS}ms` } as CSSProperties}
          onPointerEnter={() => s.point(i)}
          onClick={() => s.choose(r)}
        >
          <span className="mapsearch-name">{r.name}</span>
          {r.demo && <span className="tag tag-demo">{t.scope.corridor}</span>}
          {r.id === region && <Icon name="check" className="icon icon-sm mapsearch-check" />}
        </li>
      ))}
    </ul>
  );
}
