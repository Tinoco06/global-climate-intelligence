import { useId, useRef, useState, type ReactElement } from 'react';
import type { CatalogRegion } from '../types';
import { Segmented } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { useDismiss } from '../hooks/useDismiss';
import { COMPACT_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { useT } from '../i18n';
import { LayerOptions } from './LayerOptions';
import { modeSwitchState, view3dOf, type MapModeValue } from './mapChrome';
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
  /** the 3D view needs terrain, a single map and a device that keeps up */
  can3d: boolean;
  onRegion: (id: string) => void;
  onCoordinates: (at: Coordinates) => boolean;
  onZoom: (delta: number) => void;
  onReset: () => void;
}

interface AppearanceProps {
  options: MapOptions;
  onOptions: (o: MapOptions) => void;
  terrain: TerrainInfo | null;
  reliefPaused: boolean;
}

interface ModeProps extends AppearanceProps {
  can3d: boolean;
}

interface OrbProps {
  icon: IconName;
  label: string;
  onClick: () => void;
}

/**
 * One orb: a disc of glass and the button on it. The disc leans towards the mouse and sinks under a press; the button
 * stays still on it (data-magnetic="off"), so the two never slide apart (map.css).
 */
function Orb({ icon, label, onClick }: OrbProps) {
  return (
    <div className="maptools-group" data-magnetic="on">
      <button type="button" className="icon-btn maptool" data-magnetic="off" aria-label={label} title={label} onClick={onClick}>
        <Icon name={icon} />
      </button>
    </div>
  );
}

/**
 * Find a place, move the camera, choose how the layers look, and switch between the two views of the same data: the
 * oblique "3D Terreno" and the overhead "2D Científico".
 */
export function MapTools({ regions, region, options, onOptions, terrain, reliefPaused, can3d, onRegion, onCoordinates, onZoom, onReset }: Props): ReactElement {
  const t = useT();
  const compact = useMediaQuery(COMPACT_QUERY);
  return (
    <>
      <MapModeSwitch options={options} onOptions={onOptions} terrain={terrain} reliefPaused={reliefPaused} can3d={can3d} />
      {/* on a phone the tools stand over the country's side of the map: the camera keeps the country clear of them */}
      <div className="maptools" data-avoid="right" data-obstruct={compact ? 'right' : undefined}>
        <MapSearch regions={regions} region={region} onRegion={onRegion} onCoordinates={onCoordinates} />
        <div className="maptools-pair" role="group" aria-label={t.map.sectionAria}>
          <Orb icon="plus" label={t.map.zoomIn} onClick={() => onZoom(1)} />
          <Orb icon="minus" label={t.map.zoomOut} onClick={() => onZoom(-1)} />
        </div>
        <Orb icon="reset" label={t.map.reset} onClick={onReset} />
        <LayersTool options={options} onOptions={onOptions} terrain={terrain} reliefPaused={reliefPaused} />
      </div>
    </>
  );
}

/** The layers button and its menu: how the data is drawn, the names, the grid and the relief. */
function LayersTool({ options, onOptions, terrain, reliefPaused }: AppearanceProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const uid = useId().replace(/:/g, '');
  const wrap = useRef<HTMLDivElement | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const pop = useRef<HTMLDivElement | null>(null);
  useDismiss(open, wrap, opener, () => setOpen(false));
  useToolPopover(pop, wrap, open);
  return (
    <div className="maptools-group" data-magnetic="on" ref={wrap}>
      <button
        ref={opener}
        type="button"
        className="icon-btn maptool"
        data-magnetic="off"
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
  );
}

/**
 * "3D Terreno | 2D Científico". Both views draw the same published values. While the map cannot tilt (no elevation,
 * the comparison, a device that cannot keep up) the switch stays on 2D, disabled, and says why; the reader's choice is
 * kept for when 3D comes back. In 3D the exaggeration of the relief is stated beside the switch.
 */
function MapModeSwitch({ options, onOptions, terrain, reliefPaused, can3d }: ModeProps) {
  const t = useT();
  const why = `mapmode-${useId().replace(/:/g, '')}`;
  const { value, flat } = modeSwitchState({ view3d: options.view3d, can3d, hasTerrain: terrain !== null, paused: reliefPaused });
  const choose = (mode: MapModeValue) => onOptions({ ...options, view3d: view3dOf(mode) });
  return (
    <div className="mapmode" data-avoid="">
      <fieldset className="maptools-group mapmode-group" disabled={flat !== null} aria-describedby={flat ? why : undefined}>
        <Segmented
          className="mapmode-seg"
          label={t.map.mode}
          options={[
            { value: '3d', label: <ModeLabel text={t.map.mode3d} />, title: t.map.mode3dTitle },
            { value: '2d', label: <ModeLabel text={t.map.mode2d} />, title: t.map.mode2dTitle },
          ]}
          value={value}
          onChange={choose}
        />
      </fieldset>
      {flat && (
        <p className="maptools-group mapmode-note" id={why}>
          {t.map.flat[flat]}
        </p>
      )}
      {!flat && value === '3d' && terrain && <p className="maptools-group mapmode-note num">{t.map.relief3d(terrain.exaggeration)}</p>}
    </div>
  );
}

/**
 * "3D Terreno": the code leads and the word follows, quieter. Where the top edge of the map is crowded the word steps
 * back to screen readers only (map.css), so the option keeps its whole name.
 */
function ModeLabel({ text }: { text: string }) {
  const cut = text.indexOf(' ');
  if (cut < 0) return <span className="mapmode-code">{text}</span>;
  return (
    <>
      <span className="mapmode-code">{text.slice(0, cut)}</span>
      <span className="mapmode-word">{text.slice(cut)}</span>
    </>
  );
}
