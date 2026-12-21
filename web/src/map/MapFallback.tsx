import { useMemo } from 'react';
import type { LoadedPackage, ProductId } from '../types';
import { polygonsOf, type PolygonRings } from '../domain/labels';
import { recordAt } from '../domain/stats';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { productTerm } from '../domain/products';
import { useI18n } from '../i18n';
import { COMPARE_SIDES, type MapView } from './types';

interface Props {
  pkg: LoadedPackage;
  view: MapView;
  region: string;
  onSelectRegion: (id: string) => void;
}

const WIDTH = 640;
const PAD = 8;

interface Shape {
  id: string;
  name: string;
  d: string;
}

/** Equirectangular projection scaled by the cosine of the mean latitude: good enough for a country this size. */
function project(pkg: LoadedPackage): { shapes: Shape[]; height: number } {
  const depts = pkg.boundaries.features.filter((f) => f.properties.level === 'department');
  const polys = depts.map((f) => polygonsOf(f.geometry));
  const points = polys.flat(3);
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  const [w, e, s, n] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const k = Math.cos((((s + n) / 2) * Math.PI) / 180);
  const scale = (WIDTH - 2 * PAD) / ((e - w) * k);
  const x = (lon: number) => PAD + (lon - w) * k * scale;
  const y = (lat: number) => PAD + (n - lat) * scale;
  const path = (p: PolygonRings[]) =>
    p.flatMap((rings) => rings.map((ring) => `M${ring.map(([lon, lat]) => `${x(lon).toFixed(1)},${y(lat).toFixed(1)}`).join('L')}Z`)).join('');
  return {
    shapes: depts.map((f, i) => ({ id: f.properties.id, name: f.properties.name, d: path(polys[i] ?? []) })),
    height: Math.ceil(2 * PAD + (n - s) * scale),
  };
}

/**
 * The map for browsers that cannot draw it with the graphics card: each department in the class of its mean, as
 * published. It says plainly that it is a summary, not the cells.
 */
export function MapFallback({ pkg, view, region, onSelectRegion }: Props) {
  const { t, classNames, locale } = useI18n();
  const { shapes, height } = useMemo(() => project(pkg), [pkg]);
  // outlook probabilities belong to 1° cells, not departments: the drawing stays neutral and the panel has them
  const product: ProductId | null = view.mode === 'outlook' ? null : view.mode === 'compare' ? COMPARE_SIDES.left : view.product;
  const describe = (id: string) => {
    if (!product) return { fill: 'var(--fallback-land)', text: '' };
    const mean = recordAt(pkg.stats[product], id, view.date).record?.mean ?? null;
    const cls = classOf(mean, pkg.catalog.legend);
    return cls
      ? { fill: cls.color, text: `${fmtNum(mean) ?? ''}, ${classLabel(cls, classNames, locale)}` }
      : { fill: 'url(#fallback-nodata)', text: t.map.deptLabelNoData };
  };
  return (
    <div className="mapstage mapfallback" data-map="fallback">
      <p className="mapfallback-note" role="note">
        {t.map.fallback}
        {product && <span className="mapfallback-source"> {t.map.fallbackSource(productTerm(product))}</span>}
      </p>
      <svg viewBox={`0 0 ${WIDTH} ${height}`} className="mapfallback-map" role="group" aria-label={t.map.sectionAria}>
        <defs>
          <pattern id="fallback-nodata" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--fallback-land)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--fallback-hatch)" strokeWidth="1.5" />
          </pattern>
        </defs>
        {shapes.map(({ id, name, d }) => {
          const { fill, text } = describe(id);
          const select = () => onSelectRegion(id);
          return (
            <path
              key={id}
              d={d}
              fill={fill}
              className="mapfallback-dept"
              data-selected={id === region || undefined}
              role="button"
              tabIndex={0}
              aria-pressed={id === region}
              aria-label={text ? `${name}: ${text}` : name}
              onClick={select}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  select();
                }
              }}
            >
              <title>{text ? `${name}: ${text}` : name}</title>
            </path>
          );
        })}
      </svg>
    </div>
  );
}
