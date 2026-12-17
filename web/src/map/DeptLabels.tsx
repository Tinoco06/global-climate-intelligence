import { useEffect, useMemo, useRef } from 'react';
import type * as maplibregl from 'maplibre-gl';
import type { LoadedPackage, ProductId } from '../types';
import { labelPoint, placeLabels, polygonsOf, type LabelBox, type Position } from '../domain/labels';
import { recordAt } from '../domain/stats';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { classColors, fileKey, mostLikely, outlookClass } from '../domain/outlook';
import { fmtNum, fmtPct } from '../domain/format';
import { useI18n } from '../i18n';
import type { MapMode, OutlookChoice } from './MapStage';

interface Props {
  map: maplibregl.Map;
  pkg: LoadedPackage;
  mode: MapMode;
  product: ProductId;
  date: string;
  outlook: OutlookChoice;
  region: string;
  corridorIds: readonly string[] | null;
  hovered: string | null;
  onSelect: (id: string) => void;
}

interface Anchor {
  id: string;
  name: string;
  at: Position;
  area: number;
}

interface Summary {
  color: string | null;
  text: string;
}

/**
 * Department names as interface elements over the map (ADR-0005: no glyphs or symbol layers). Each name is a
 * button that selects its department; its accessible name carries the department's value and class. Positions
 * follow the camera and colliding names are hidden, selected and Dry Corridor names first.
 */
export function DeptLabels({ map, pkg, mode, product, date, outlook, region, corridorIds, hovered, onSelect }: Props) {
  const { t, classNames, locale } = useI18n();
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const sizes = useRef(new Map<string, [number, number]>());

  const anchors = useMemo<Anchor[]>(
    () =>
      pkg.boundaries.features
        .filter((f) => f.properties.level === 'department')
        .map((f) => ({
          id: f.properties.id,
          name: f.properties.name,
          at: labelPoint(polygonsOf(f.geometry)),
          area: f.properties.area_km2,
        })),
    [pkg],
  );

  const summaries = useMemo(() => {
    const out = new Map<string, Summary>();
    for (const a of anchors) {
      if (mode === 'outlook') {
        const r = pkg.outlook?.files[fileKey(outlook.source, outlook.variable)]?.regions[a.id];
        const ml = mostLikely(r);
        const k = r ? outlookClass(r) : -1;
        const text =
          ml.prob === null
            ? t.outlook.noForecast
            : ml.scenario === null
              ? t.outlook.noTilt
              : t.outlook.mostLikely(t.outlook.scenarioWord[outlook.variable][ml.scenario], `${Math.round(ml.prob)} %`);
        out.set(a.id, { color: k >= 0 ? (classColors(outlook.variable)[k] ?? null) : null, text });
        continue;
      }
      const rec = recordAt(pkg.stats[product], a.id, date).record;
      const cls = classOf(rec?.mean ?? null, pkg.catalog.legend);
      const share = fmtPct(rec?.share_le_minus1 ?? null, 0);
      out.set(a.id, {
        color: cls?.color ?? null,
        text: cls && rec
          ? `${fmtNum(rec.mean) ?? ''}, ${classLabel(cls, classNames, locale)}${share ? `; ${t.tooltip.shareDry(share)}` : ''}`
          : t.map.deptLabelNoData,
      });
    }
    return out;
  }, [anchors, pkg, mode, product, date, outlook, t, classNames, locale]);

  // ---- placement: project, measure once, declutter, write positions straight to the DOM (no React render per frame)
  useEffect(() => {
    let frame = 0;
    const container = map.getContainer();
    const layout = () => {
      frame = 0;
      const w = container.clientWidth;
      const h = container.clientHeight;
      const origin = container.getBoundingClientRect();
      const avoid = [...document.querySelectorAll<HTMLElement>('[data-obstruct], [data-avoid]')]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({ l: r.left - origin.left, t: r.top - origin.top, r: r.right - origin.left, b: r.bottom - origin.top }));
      const boxes: LabelBox[] = [];
      const pos = new Map<string, { x: number; y: number }>();
      for (const a of anchors) {
        const el = refs.current.get(a.id);
        if (!el) continue;
        let size = sizes.current.get(a.id);
        if (!size || size[0] === 0) {
          size = [el.offsetWidth, el.offsetHeight];
          sizes.current.set(a.id, size);
        }
        const p = map.project(a.at);
        const [bw, bh] = size;
        const inView = p.x > bw / 2 && p.x < w - bw / 2 && p.y > bh / 2 && p.y < h - bh / 2;
        const covered = avoid.some((r) => p.x + bw / 2 > r.l && p.x - bw / 2 < r.r && p.y + bh / 2 > r.t && p.y - bh / 2 < r.b);
        pos.set(a.id, { x: p.x, y: p.y });
        if (!inView || covered) continue;
        const inCorridor = corridorIds?.includes(a.id) ?? false;
        boxes.push({
          id: a.id,
          x: p.x,
          y: p.y,
          w: bw,
          h: bh,
          priority: a.area + (inCorridor ? 1e7 : 0),
          force: a.id === region || inCorridor || a.id === document.activeElement?.getAttribute('data-dept'),
        });
      }
      const shown = placeLabels(boxes, 3);
      for (const a of anchors) {
        const el = refs.current.get(a.id);
        const p = pos.get(a.id);
        if (!el || !p) continue;
        const size = sizes.current.get(a.id) ?? [0, 0];
        const visible = shown.has(a.id);
        el.style.transform = `translate(${Math.round(p.x - size[0] / 2)}px, ${Math.round(p.y - size[1] / 2)}px)`;
        el.toggleAttribute('data-hidden', !visible);
        el.tabIndex = visible ? 0 : -1;
        if (visible) el.removeAttribute('aria-hidden');
        else el.setAttribute('aria-hidden', 'true');
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(layout);
    };
    sizes.current.clear();
    schedule();
    map.on('move', schedule);
    map.on('resize', schedule);
    window.addEventListener('resize', schedule);
    // chrome that opens or closes (panel, popovers) changes what the names must avoid
    const ro = new ResizeObserver(schedule);
    for (const el of document.querySelectorAll('[data-obstruct], [data-avoid]')) ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      map.off('move', schedule);
      map.off('resize', schedule);
      window.removeEventListener('resize', schedule);
      ro.disconnect();
    };
  }, [map, anchors, region, corridorIds, locale]);

  return (
    <div className="dlabels" aria-label={t.scope.listAria} role="group">
      {anchors.map((a) => {
        const s = summaries.get(a.id);
        const selected = a.id === region || (corridorIds?.includes(a.id) ?? false);
        return (
          <button
            key={a.id}
            ref={(el) => {
              if (el) refs.current.set(a.id, el);
              else refs.current.delete(a.id);
            }}
            type="button"
            data-dept={a.id}
            className={`dlabel${selected ? ' is-selected' : ''}${hovered === a.id ? ' is-hover' : ''}`}
            aria-label={t.map.deptLabelAria(a.name, s?.text ?? t.map.deptLabelNoData)}
            aria-pressed={a.id === region}
            onClick={() => onSelect(a.id)}
          >
            <span className="dlabel-dot" style={{ background: s?.color ?? 'transparent' }} aria-hidden="true" />
            <span className="dlabel-name">{a.name}</span>
          </button>
        );
      })}
    </div>
  );
}
