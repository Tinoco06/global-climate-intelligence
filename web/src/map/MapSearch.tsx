import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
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

/**
 * Finds a place on the map: Honduras, any of its 18 departments, or a pair of decimal coordinates. An editable
 * combobox with a list: arrows move, Enter chooses, Escape closes.
 */
export function MapSearch({ regions, region, onRegion, onCoordinates }: Props) {
  const t = useT();
  const uid = useId().replace(/:/g, '');
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [outside, setOutside] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLUListElement | null>(null);
  const pop = useRef<HTMLDivElement | null>(null);
  const found = useMemo(() => searchRegions(regions, text), [regions, text]);
  const coordinates = useMemo(() => parseCoordinates(text), [text]);

  const close = () => {
    setOpen(false);
    setText('');
    setActive(0);
    setOutside(false);
  };
  useDismiss(open, wrap, opener, close);
  useToolPopover(pop, wrap, open);

  const choose = (r: CatalogRegion | undefined) => {
    if (!r) return;
    onRegion(r.id);
    close();
    opener.current?.focus();
  };
  const go = () => {
    if (!coordinates) return choose(found[active]);
    if (!onCoordinates(coordinates)) return setOutside(true);
    close();
    opener.current?.focus();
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

  const options = coordinates ? [] : found;
  return (
    <div className="maptools-group" ref={wrap}>
      <button
        ref={opener}
        type="button"
        className="icon-btn"
        aria-label={t.map.search}
        title={t.map.search}
        aria-expanded={open}
        aria-controls={`search-${uid}`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="search" />
      </button>
      {open && (
        <div ref={pop} popover="manual" className="mappop mapsearch" id={`search-${uid}`}>
          <input
            type="text"
            className="mapsearch-input"
            role="combobox"
            aria-label={t.map.search}
            aria-expanded={options.length > 0}
            aria-controls={`search-list-${uid}`}
            aria-activedescendant={options[active] ? `search-${uid}-${options[active].id}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            placeholder={t.map.searchPlaceholder}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setActive(0);
              setOutside(false);
            }}
            onKeyDown={onKey}
          />
          <ul className="mapsearch-list" id={`search-list-${uid}`} role="listbox" aria-label={t.scope.listAria} ref={list}>
            {options.map((r, i) => (
              <li
                key={r.id}
                id={`search-${uid}-${r.id}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'scope-item is-active' : 'scope-item'}
                onPointerEnter={() => setActive(i)}
                onClick={() => choose(r)}
              >
                <span>{r.name}</span>
                {r.demo && <span className="tag tag-demo">{t.scope.corridor}</span>}
                {r.id === region && <Icon name="check" className="icon icon-sm" />}
              </li>
            ))}
          </ul>
          <p className="mapsearch-note" role="status">
            {outside ? t.map.searchOutside : coordinates ? t.map.searchGo : found.length === 0 ? t.map.searchNone : t.map.searchHint}
          </p>
        </div>
      )}
    </div>
  );
}
