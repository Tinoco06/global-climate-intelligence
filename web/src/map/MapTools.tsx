import { useId, useRef, useState } from 'react';
import type { CatalogRegion } from '../types';
import { Icon, type IconName } from '../components/Icon';
import { useDismiss } from '../hooks/useDismiss';
import { COMPACT_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { useT } from '../i18n';
import { LayerOptions } from './LayerOptions';
import { MapSearch } from './MapSearch';
import type { MapOptions } from './options';
import type { Coordinates } from './search';
import type { TerrainInfo } from './terrain';
import { useToolPopover } from './useToolPopover';

interface Props {
  regions: readonly CatalogRegion[];
  region: string;
  options: MapOptions;
  onOptions: (o: MapOptions) => void;
  terrain: TerrainInfo | null;
  /** the device cannot keep up: the relief shading waits */
  reliefPaused: boolean;
  /** the 3D view needs terrain and a single map: not in the side-by-side comparison */
  can3d: boolean;
  onRegion: (id: string) => void;
  onCoordinates: (at: Coordinates) => boolean;
  onZoom: (delta: number) => void;
  onReset: () => void;
}

function ToolButton({ icon, label, onClick, pressed }: { icon: IconName; label: string; onClick: () => void; pressed?: boolean }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}

/** Find a place, move the camera, tilt into 3D, and choose how the layers look. */
export function MapTools({ regions, region, options, onOptions, terrain, reliefPaused, can3d, onRegion, onCoordinates, onZoom, onReset }: Props) {
  const t = useT();
  const compact = useMediaQuery(COMPACT_QUERY);
  const [open, setOpen] = useState(false);
  const uid = useId().replace(/:/g, '');
  const wrap = useRef<HTMLDivElement | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const pop = useRef<HTMLDivElement | null>(null);
  useDismiss(open, wrap, opener, () => setOpen(false));
  useToolPopover(pop, wrap, open);
  return (
    // on a phone the tools stand over the country's side of the map: the camera keeps the country clear of them
    <div className="maptools" data-avoid="right" data-obstruct={compact ? 'right' : undefined}>
      <MapSearch regions={regions} region={region} onRegion={onRegion} onCoordinates={onCoordinates} />
      <div className="maptools-group" role="group" aria-label={t.map.sectionAria}>
        <ToolButton icon="plus" label={t.map.zoomIn} onClick={() => onZoom(1)} />
        <ToolButton icon="minus" label={t.map.zoomOut} onClick={() => onZoom(-1)} />
        <ToolButton icon="reset" label={t.map.reset} onClick={onReset} />
      </div>
      <div className="maptools-group" ref={wrap}>
        {can3d && <ToolButton icon="terrain" label={t.map.view3d} pressed={options.view3d} onClick={() => onOptions({ ...options, view3d: !options.view3d })} />}
        <button
          ref={opener}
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
        {open && (
          <div ref={pop} popover="manual" className="mappop layerpop" id={`layers-${uid}`} role="group" aria-labelledby={`layers-${uid}-t`}>
            <p className="layerpop-title" id={`layers-${uid}-t`}>
              {t.map.layers}
            </p>
            <LayerOptions options={options} onOptions={onOptions} terrain={terrain} reliefPaused={reliefPaused} />
          </div>
        )}
      </div>
    </div>
  );
}
