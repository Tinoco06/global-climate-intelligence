import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { LoadedPackage } from '../types';
import type { Theme } from '../prefs';
import { classesFor } from '../domain/cells';
import { clampDivider, dividerKey } from '../domain/swipe';
import { productPlain, productTermTagged } from '../domain/products';
import { MOTION } from '../motion';
import { useReducedMotion } from '../hooks/useMediaQuery';
import { useI18n } from '../i18n';
import { MAP_PALETTES } from './palette';
import { applyPalette, baseStyle, buildStyle, CellBuffers } from './layers';

interface Props {
  pkg: LoadedPackage;
  main: maplibregl.Map;
  theme: Theme;
  date: string;
  opacity: number;
  graticule: boolean;
  divider: number;
  onDivider: (x: number) => void;
  onMap: (m: maplibregl.Map | null) => void;
}

/**
 * Side-by-side comparison on the map: a second, non-interactive map with the climate reconstruction (ERA5) is
 * revealed right of a divider, over the satellite-and-station estimate (CHIRPS). Both follow the same camera and
 * show the same date. The two sources are only ever placed side by side, never blended.
 */
export function CompareSwipe({ pkg, main, theme, date, opacity, graticule, divider, onDivider, onMap }: Props) {
  const { t, locale } = useI18n();
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const buffers = useRef<CellBuffers | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const m = new maplibregl.Map({
      container: el,
      style: baseStyle(MAP_PALETTES[themeRef.current]),
      center: main.getCenter(),
      zoom: main.getZoom(),
      interactive: false,
      attributionControl: false,
      renderWorldCopies: false,
    });
    const sync = () => m.jumpTo({ center: main.getCenter(), zoom: main.getZoom(), bearing: main.getBearing(), pitch: main.getPitch() });
    m.on('load', () => {
      buildStyle(m, {
        pkg,
        palette: MAP_PALETTES[themeRef.current],
        products: ['spa03'],
        outlook: false,
        interactive: false,
        fadeMs: MOTION.layerFade,
      });
      buffers.current = new CellBuffers(m, MOTION.layerFade);
      sync();
      setMap(m);
      onMap(m);
    });
    main.on('move', sync);
    const ro = new ResizeObserver(() => {
      m.resize();
      sync();
    });
    ro.observe(el);
    return () => {
      main.off('move', sync);
      ro.disconnect();
      buffers.current = null;
      onMap(null);
      setMap(null);
      m.remove();
    };
    // one comparison map per main map and package
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [main, pkg]);

  useEffect(() => {
    if (map) applyPalette(map, MAP_PALETTES[theme]);
  }, [map, theme]);

  useEffect(() => {
    const b = buffers.current;
    if (!map || !b) return;
    b.setFadeMs(reduced ? 0 : MOTION.layerFade);
    b.setVisible('spa03', true);
    b.show('spa03', date, classesFor(pkg, 'spa03', date), opacity, !reduced);
    // opacity has its own effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, pkg, date, reduced]);

  useEffect(() => {
    if (map) buffers.current?.setOpacity('spa03', opacity);
  }, [map, opacity]);

  useEffect(() => {
    if (map?.getLayer('graticule')) map.setLayoutProperty('graticule', 'visibility', graticule ? 'visible' : 'none');
  }, [map, graticule]);

  const dragging = useRef(false);
  const fromPointer = (e: PointerEvent<HTMLElement>) => {
    const r = stage.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    onDivider(clampDivider((e.clientX - r.left) / r.width));
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const next = dividerKey(divider, e.key);
    if (next === null) return;
    e.preventDefault();
    onDivider(next);
  };

  const pct = `${(divider * 100).toFixed(1)}%`;
  const left = `${productPlain('spc03', locale)} (${productTermTagged(pkg.catalog, 'spc03')})`;
  const right = `${productPlain('spa03', locale)} (${productTermTagged(pkg.catalog, 'spa03')})`;
  return (
    <div className="swipe" ref={stage}>
      <div ref={ref} className="swipe-map" style={{ clipPath: `inset(0 0 0 ${pct})` }} aria-hidden="true" />
      <div className="swipe-line" style={{ left: pct }} aria-hidden="true" />
      <div className="swipe-tags" style={{ left: pct }} aria-hidden="true">
        <span className="swipe-tag swipe-tag-left">{left}</span>
        <span className="swipe-tag swipe-tag-right">{right}</span>
      </div>
      <button
        type="button"
        className="swipe-handle"
        style={{ left: pct }}
        role="slider"
        aria-label={t.map.divider}
        aria-valuemin={4}
        aria-valuemax={96}
        aria-valuenow={Math.round(divider * 100)}
        aria-valuetext={t.map.dividerText(left, right, `${Math.round(divider * 100)} %`)}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (dragging.current) fromPointer(e);
        }}
        onPointerUp={(e) => {
          dragging.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="m9 7-5 5 5 5M15 7l5 5-5 5" />
        </svg>
      </button>
    </div>
  );
}
