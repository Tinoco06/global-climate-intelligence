import { Segmented } from '../components/ui';
import { useT } from '../i18n';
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

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="layerpop-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** How the map looks. None of these options changes a value, a class or a statistic. */
export function LayerOptions({ options, onOptions, terrain, reliefPaused }: Props) {
  const t = useT();
  const set = (change: Partial<MapOptions>) => onOptions({ ...options, ...change });
  return (
    <>
      <label className="layerpop-range">
        <span className="layerpop-row">
          <span>{t.map.opacity}</span>
          <span className="num faint">{Math.round(options.opacity * 100)} %</span>
        </span>
        <input
          type="range"
          min={MIN_OPACITY * 100}
          max={100}
          step={5}
          value={Math.round(options.opacity * 100)}
          onChange={(e) => set({ opacity: Number(e.target.value) / 100 })}
        />
      </label>
      <div className="layerpop-checks">
        <Check label={t.map.labels} checked={options.labels} onChange={(labels) => set({ labels })} />
        <Check label={t.map.graticule} checked={options.graticule} onChange={(graticule) => set({ graticule })} />
        {terrain && <Check label={t.map.relief} checked={options.relief} onChange={(relief) => set({ relief })} />}
      </div>
      {terrain && options.relief && reliefPaused && <p className="layerpop-note">{t.map.reliefPaused}</p>}
      {/* each drawing names what it changes in its title: only the colours, never a value or a class */}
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
        <div className="layerpop-range">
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
      <div className="layerpop-notes">
        <p className="layerpop-note">{t.map.contextNote}</p>
        <p className="layerpop-note">{terrain ? t.map.terrainNote(terrain.credit, terrain.exaggeration) : t.map.noTerrain}</p>
      </div>
    </>
  );
}
