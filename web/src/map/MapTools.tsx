import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { useT } from '../i18n';
import type { MapOptions } from './MapStage';

interface Props {
  options: MapOptions;
  onOptions: (o: MapOptions) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
}

/** Zoom, reset to Honduras and the layer options (data opacity, names, graticule). */
export function MapTools({ options, onOptions, onZoomIn, onZoomOut, onReset }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const uid = useId().replace(/:/g, '');
  const wrap = useRef<HTMLDivElement | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="maptools" ref={wrap} data-avoid="right">
      <div className="maptools-group" role="group" aria-label={t.map.sectionAria}>
        <button type="button" className="icon-btn" aria-label={t.map.zoomIn} title={t.map.zoomIn} onClick={onZoomIn}>
          <Icon name="plus" />
        </button>
        <button type="button" className="icon-btn" aria-label={t.map.zoomOut} title={t.map.zoomOut} onClick={onZoomOut}>
          <Icon name="minus" />
        </button>
        <button type="button" className="icon-btn" aria-label={t.map.reset} title={t.map.reset} onClick={onReset}>
          <Icon name="reset" />
        </button>
      </div>
      <div className="maptools-group">
        <button
          ref={btn}
          type="button"
          className="icon-btn"
          aria-label={t.map.layers}
          title={t.map.layers}
          aria-expanded={open}
          aria-controls={`layers-${uid}`}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="layers" />
        </button>
      </div>
      {open && (
        <div className="layerpop" id={`layers-${uid}`} role="group" aria-labelledby={`layers-${uid}-t`}>
          <p className="layerpop-title" id={`layers-${uid}-t`}>
            {t.map.layers}
          </p>
          <label className="layerpop-range">
            <span className="layerpop-row">
              <span>{t.map.opacity}</span>
              <span className="num faint">{Math.round(options.opacity * 100)} %</span>
            </span>
            <input
              type="range"
              min={35}
              max={100}
              step={5}
              value={Math.round(options.opacity * 100)}
              onChange={(e) => onOptions({ ...options, opacity: Number(e.target.value) / 100 })}
            />
          </label>
          <label className="layerpop-check">
            <input type="checkbox" checked={options.labels} onChange={(e) => onOptions({ ...options, labels: e.target.checked })} />
            <span>{t.map.labels}</span>
          </label>
          <label className="layerpop-check">
            <input
              type="checkbox"
              checked={options.graticule}
              onChange={(e) => onOptions({ ...options, graticule: e.target.checked })}
            />
            <span>{t.map.graticule}</span>
          </label>
          <p className="layerpop-note">{t.map.contextNote}</p>
          <p className="layerpop-note">{t.map.noTerrain}</p>
        </div>
      )}
    </div>
  );
}
