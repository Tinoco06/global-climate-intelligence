import type { CSSProperties, ReactElement } from 'react';
import { Segmented } from '../components/ui';
import { useT } from '../i18n';
import { rangeFill } from './mapChrome';
import { MIN_OPACITY, type MapOptions } from './options';
import type { TerrainInfo } from './terrain';

interface Props {
  options: MapOptions;
  onOptions: (o: MapOptions) => void;
  /** null when this copy of GCI was published without elevation data */
  terrain: TerrainInfo | null;
  /** the device cannot keep up: the relief shading waits */
  reliefPaused: boolean;
}

type Change = (change: Partial<MapOptions>) => void;

/** An on/off row: the words first, the switch at the end of the row; the whole row answers the pointer. */
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="layerpop-check">
      <span>{label}</span>
      <input type="checkbox" role="switch" className="layerpop-switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Opacity of the data layer, 35–100 %: the part of the track left of the thumb is filled. */
function Opacity({ value, set }: { value: number; set: Change }) {
  const t = useT();
  const pct = Math.round(value * 100);
  const min = MIN_OPACITY * 100;
  return (
    <label className="layerpop-range">
      <span className="layerpop-row">
        <span>{t.map.opacity}</span>
        <span className="num layerpop-value">{pct} %</span>
      </span>
      <input
        type="range"
        className="layerpop-slider"
        min={min}
        max={100}
        step={5}
        value={pct}
        style={{ '--fill': `${rangeFill(pct, min, 100)}%` } as CSSProperties}
        onChange={(e) => set({ opacity: Number(e.target.value) / 100 })}
      />
    </label>
  );
}

/** How the drought indicator is drawn; each drawing names what it changes in its title: only the colours. */
function Drawing({ options, set }: { options: MapOptions; set: Change }) {
  const t = useT();
  return (
    <div className="layerpop-section">
      <div className="layerpop-range">
        <span>{t.mapLegend.render}</span>
        <Segmented
          label={t.mapLegend.render}
          options={[
            { value: 'smooth', label: t.mapLegend.smooth, title: t.mapLegend.smoothNote },
            { value: 'native', label: t.mapLegend.native, title: t.mapLegend.nativeNote },
          ]}
          value={options.render}
          onChange={(render) => set({ render })}
        />
      </div>
      {options.render === 'smooth' && (
        <div className="layerpop-range layerpop-enter">
          <span>{t.map.interp}</span>
          <Segmented
            label={t.map.interp}
            options={[
              { value: 'bilinear', label: t.map.bilinear },
              { value: 'bicubic', label: t.map.bicubic },
            ]}
            value={options.interp}
            onChange={(interp) => set({ interp })}
          />
        </div>
      )}
    </div>
  );
}

/** How the map looks. None of these options changes a value, a class or a statistic. */
export function LayerOptions({ options, onOptions, terrain, reliefPaused }: Props): ReactElement {
  const t = useT();
  const set: Change = (change) => onOptions({ ...options, ...change });
  return (
    <>
      <Drawing options={options} set={set} />
      <div className="layerpop-section">
        <Opacity value={options.opacity} set={set} />
        <div className="layerpop-checks">
          <Toggle label={t.map.labels} checked={options.labels} onChange={(labels) => set({ labels })} />
          <Toggle label={t.map.graticule} checked={options.graticule} onChange={(graticule) => set({ graticule })} />
          {terrain && <Toggle label={t.map.relief} checked={options.relief} onChange={(relief) => set({ relief })} />}
        </div>
        {terrain && options.relief && reliefPaused && <p className="layerpop-note">{t.map.reliefPaused}</p>}
      </div>
      <div className="layerpop-notes">
        <p className="layerpop-note">{t.map.contextNote}</p>
        <p className="layerpop-note">{terrain ? t.map.terrainCredit(terrain.credit) : t.map.noTerrain}</p>
      </div>
    </>
  );
}
