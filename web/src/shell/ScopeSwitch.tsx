import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { CatalogRegion } from '../types';
import type { Scope } from '../domain/scope';
import { Icon } from '../components/Icon';
import { useI18n } from '../i18n';

interface Props {
  scope: Scope;
  region: string;
  departments: readonly CatalogRegion[];
  onNational: () => void;
  onDepartment: (id: string) => void;
  onCorridor: () => void;
  compact?: boolean;
}

/**
 * National, department or Dry Corridor. The department button opens a listbox of the 18 departments
 * (arrow keys, Home/End, type-ahead, Enter to choose, Escape to close).
 */
export function ScopeSwitch({ scope, region, departments, onNational, onDepartment, onCorridor, compact = false }: Props) {
  const { t, locale } = useI18n();
  const uid = useId().replace(/:/g, '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const btn = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLUListElement | null>(null);
  const wrap = useRef<HTMLDivElement | null>(null);
  const typed = useRef({ text: '', at: 0 });
  const sorted = [...departments].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const current = departments.find((d) => d.id === region);

  useEffect(() => {
    if (!open) return;
    const i = Math.max(0, sorted.findIndex((d) => d.id === region));
    setActive(i);
    requestAnimationFrame(() => list.current?.focus());
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
    // the list is sorted from props on every render; the active index is reset only when it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const choose = (i: number) => {
    const d = sorted[i];
    if (!d) return;
    onDepartment(d.id);
    setOpen(false);
    btn.current?.focus();
  };

  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const n = sorted.length;
    if (e.key === 'ArrowDown') setActive((a) => Math.min(n - 1, a + 1));
    else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(n - 1);
    else if (e.key === 'Enter' || e.key === ' ') choose(active);
    else if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false);
      if (e.key === 'Escape') btn.current?.focus();
      return;
    } else if (e.key.length === 1 && /\S/.test(e.key)) {
      const now = performance.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
      const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      const hit = sorted.findIndex((d) => fold(d.name).startsWith(fold(typed.current.text)));
      if (hit >= 0) setActive(hit);
    } else return;
    e.preventDefault();
  };

  return (
    <div className={`scope${compact ? ' is-compact' : ''}`} role="group" aria-label={t.scope.aria} ref={wrap}>
      <button type="button" className="scope-opt" aria-pressed={scope === 'national'} onClick={onNational}>
        {t.scope.national}
      </button>
      <button
        ref={btn}
        type="button"
        className="scope-opt scope-dept"
        aria-pressed={scope === 'department'}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`scope-list-${uid}`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="scope-dept-text">{scope === 'department' && current ? current.name : t.scope.department}</span>
        <Icon name="chevronDown" className="icon icon-sm" />
      </button>
      <button type="button" className="scope-opt" aria-pressed={scope === 'corridor'} onClick={onCorridor}>
        {t.scope.corridor}
      </button>
      {open && (
        <ul
          ref={list}
          id={`scope-list-${uid}`}
          className="scope-list"
          role="listbox"
          tabIndex={-1}
          aria-label={t.scope.listAria}
          aria-activedescendant={`scope-${uid}-${active}`}
          onKeyDown={onListKey}
          lang={locale === 'es' ? undefined : 'es'}
        >
          {sorted.map((d, i) => (
            <li
              key={d.id}
              id={`scope-${uid}-${i}`}
              data-i={i}
              role="option"
              aria-selected={d.id === region}
              className={`scope-item${i === active ? ' is-active' : ''}`}
              onPointerEnter={() => setActive(i)}
              onClick={() => choose(i)}
            >
              <span>{d.name}</span>
              {d.demo && <span className="tag tag-demo">{t.scope.corridor}</span>}
              {d.id === region && <Icon name="check" className="icon icon-sm" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
