import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LoadedPackage, ProductId } from './types';
import { PRODUCT_IDS } from './types';
import type { Selection, ViewId } from './state';
import { WIDE_VIEWS } from './state';
import { clearCenterFraction } from './map/geometry';
import type { Prefs, Theme } from './prefs';
import type { Locale } from './i18n/locale';
import { formatDateLong, formatSeason, formatSeasonShort } from './domain/dates';
import { recordAt } from './domain/stats';
import { corridorRegions, scopeOf } from './domain/scope';
import { peakDeficit, stripesFor, type PlaybackSpeed } from './domain/timeline';
import { fmtPct } from './domain/format';
import { productPlain, productTerm, productText } from './domain/products';
import { COMPACT_QUERY, useMediaQuery } from './hooks/useMediaQuery';
import { usePlayback } from './hooks/usePlayback';
import { useI18n } from './i18n';
import { MapStage, type CameraRequest, type MapOptions } from './map/MapStage';
import { OutlookLegend, SpiLegend } from './map/Legends';
import { TopBar } from './shell/TopBar';
import { ScopeSwitch } from './shell/ScopeSwitch';
import { Nav } from './shell/Nav';
import { BottomSheet, SidePanel, type SheetState } from './shell/Panel';
import { Timeline, type TimelineMarker, type TimelineRow } from './shell/Timeline';
import { Segmented } from './components/ui';
import { Readout } from './views/Readout';
import type { OutlookChoice, ViewProps } from './views/common';
import { ExploreView } from './views/ExploreView';
import { RisksView } from './views/RisksView';
import { CorridorView } from './views/CorridorView';
import { CompareView } from './views/CompareView';
import { OutlookView } from './views/OutlookView';
import { IntelligenceView } from './views/IntelligenceView';
import { SourcesView } from './views/SourcesView';
import {
  cameraTarget,
  initialSelection,
  mapModeFor,
  selectionForProduct,
  selectionForView,
  timelineDates,
  timelineSources,
  viewAfterRegion,
} from './workspaceRules';

interface Props {
  pkg: LoadedPackage;
  prefs: Prefs;
  onTheme: (t: Theme) => void;
  onLocale: (l: Locale) => void;
}

/** The data source of the map and figures. Disabled in the compare view, where both are always shown. */
function SourceSwitch({ pkg, product, onProduct, disabled, compact }: { pkg: LoadedPackage; product: ProductId; onProduct: (p: ProductId) => void; disabled: boolean; compact: boolean }) {
  const { t, locale } = useI18n();
  return (
    <fieldset className="source-switch" disabled={disabled}>
      <legend className="sr-only">{t.controls.product}</legend>
      <Segmented
        label={t.controls.product}
        options={PRODUCT_IDS.map((p) => ({
          value: p,
          label: productTerm(p),
          sub: compact ? undefined : productPlain(p, locale),
          title: productText(pkg.catalog, p, locale),
        }))}
        value={product}
        onChange={onProduct}
      />
    </fieldset>
  );
}

/** The observatory: the map is the instrument; chrome floats over it and is measured so the camera keeps clear of it. */
export function Workspace({ pkg, prefs, onTheme, onLocale }: Props) {
  const { t, locale } = useI18n();
  const { catalog } = pkg;
  const compact = useMediaQuery(COMPACT_QUERY);
  const chromeRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);

  const [sel, setSel] = useState<Selection>(() => initialSelection(catalog));
  const [view, setView] = useState<ViewId>('explore');
  const [olChoice, setOlChoice] = useState<OutlookChoice>({ source: 'iri', variable: 'precip' });
  const [cellId, setCellId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [camera, setCamera] = useState<CameraRequest>({ target: 'HN', n: 0 });
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [divider, setDivider] = useState(0.5);
  const [options, setOptions] = useState<MapOptions>({ opacity: 0.9, labels: true, graticule: true });
  const [panelOpen, setPanelOpen] = useState(true);
  const [sheet, setSheet] = useState<SheetState>('peek');

  const fly = useCallback((target: string) => setCamera((c) => ({ target, n: c.n + 1 })), []);

  // The compare divider starts in the middle of the map the chrome leaves clear. The dock spans exactly that
  // span and its sides are not animated, so it is measured once the new layout is committed.
  const centerDivider = useCallback(() => {
    window.requestAnimationFrame(() => {
      const dock = chromeRef.current?.querySelector<HTMLElement>('.dock');
      const stage = stageRef.current;
      if (!dock || !stage) return;
      const d = dock.getBoundingClientRect();
      setDivider(clearCenterFraction(stage.getBoundingClientRect(), { left: d.left, right: d.right }));
    });
  }, []);
  const corridorIds = useMemo(() => corridorRegions(catalog).map((r) => r.id), [catalog]);
  const mode = mapModeFor(view, pkg.outlook !== null);

  // ---- selection
  const setDate = useCallback((date: string) => {
    setNotice(null);
    setSel((s) => (s.date === date ? s : { ...s, date }));
  }, []);

  const setProduct = useCallback(
    (p: ProductId) => {
      if (p === sel.product) return;
      const next = selectionForProduct(catalog, sel, p);
      setNotice(next.snap.snapped ? t.controls.snapNotice(productText(catalog, p, locale), formatDateLong(sel.date, locale), formatDateLong(next.snap.date, locale)) : null);
      setSel(next.sel);
      setCellId(null);
    },
    [catalog, sel, t, locale],
  );

  const selectRegion = useCallback(
    (id: string) => {
      const nextView = viewAfterRegion(catalog, view, id);
      if (nextView !== view) setView(nextView);
      setSel((s) => (s.region === id ? s : { ...s, region: id }));
      setCellId(null);
      fly(id);
    },
    [catalog, view, fly],
  );

  const goView = useCallback(
    (v: ViewId) => {
      if (v === view) return;
      if (v === 'outlook') setPlaying(false);
      setSel((s) => selectionForView(catalog, v, s));
      setView(v);
      if (v === 'compare') centerDivider();
      if (v === 'territory' || view === 'territory') fly(cameraTarget(v, sel.region));
      if (compact && sheet === 'peek') setSheet('half');
    },
    [catalog, view, sel.region, fly, centerDivider, compact, sheet],
  );

  // ---- timeline: rows, markers and playback over the available dates only
  const dates = useMemo(() => timelineDates(catalog, view, sel.product), [catalog, view, sel.product]);
  const sources = timelineSources(catalog, view, sel);
  const rows: TimelineRow[] = useMemo(
    () =>
      sources.map((s) => ({
        id: s.id,
        label: view === 'compare' ? productTerm(s.product) : (catalog.regions.find((r) => r.id === s.region)?.name ?? s.region),
        stripes: stripesFor(pkg.stats[s.product], s.region),
      })),
    // sources is derived from these inputs
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pkg, catalog, view, sel.product, sel.region],
  );
  const first = sources[0];
  const shareAt = (d: string) => (first ? (recordAt(pkg.stats[first.product], first.region, d).record?.share_le_minus1 ?? null) : null);
  const peak = first ? peakDeficit(pkg.stats[first.product], first.region) : null;
  const markers: TimelineMarker[] = peak ? [{ date: peak.date, kind: 'peak', label: t.timeline.peak(fmtPct(peak.share, 0) ?? '', formatDateLong(peak.date, locale)) }] : [];
  const valid = catalog.outlook.valid;
  const forecast =
    mode === 'outlook' && valid
      ? { label: t.timeline.forecastWindow(formatSeason(valid.from, valid.to, locale)), short: formatSeasonShort(valid.from, valid.to, locale) }
      : null;
  const note = view === 'compare' ? t.timeline.commonPeriod : forecast ? t.timeline.forecastNote : undefined;

  usePlayback({ dates, selected: sel.date, playing, speed, onSelect: setDate, onStop: () => setPlaying(false) });

  // ---- views
  const viewProps: ViewProps = { pkg, sel, onDate: setDate, onRegion: selectRegion, onProduct: setProduct, onView: goView };
  const content = renderView(view, viewProps, olChoice, setOlChoice);
  const readout = (
    <Readout pkg={pkg} sel={sel} view={view} outlook={olChoice} notice={notice} onDismissNotice={() => setNotice(null)} />
  );
  const footer = (
    <>
      <p lang="es">{catalog.synthetic ? t.footer.synthetic : t.footer.real}</p>
      <p>
        {t.footer.package} <span className="num">{pkg.manifest.package_id}</span>
      </p>
    </>
  );
  const scope = (
    <ScopeSwitch
      scope={scopeOf(view, sel.region)}
      region={sel.region}
      departments={catalog.regions.filter((r) => r.level === 'department')}
      onNational={() => {
        if (view === 'territory') setView('explore');
        selectRegion('HN');
      }}
      onDepartment={selectRegion}
      onCorridor={() => goView('territory')}
      compact={compact}
    />
  );
  const source = <SourceSwitch pkg={pkg} product={sel.product} onProduct={setProduct} disabled={view === 'compare'} compact={compact} />;
  const legend = mode === 'outlook' ? <OutlookLegend variable={olChoice.variable} /> : <SpiLegend legend={catalog.legend} />;
  const timeline = (
    <Timeline
      year={catalog.year}
      dates={dates}
      selected={sel.date}
      onSelect={setDate}
      rows={rows}
      shareAt={shareAt}
      legend={catalog.legend}
      playing={playing}
      onPlaying={setPlaying}
      speed={speed}
      onSpeed={setSpeed}
      markers={markers}
      forecast={forecast}
      note={note}
      compact={compact}
    />
  );

  return (
    <div
      className={`app${compact ? ' is-compact' : ''}${mode === 'outlook' ? ' is-forecast' : ''}${WIDE_VIEWS.includes(view) ? ' is-wide' : ''}${panelOpen || compact ? '' : ' is-panel-closed'}`}
      data-view={view}
    >
      <a className="skip" href="#panel-body">
        {t.app.skip}
      </a>
      {catalog.synthetic && (
        <p className="banner-synthetic" role="alert">
          {t.banner.synthetic}
        </p>
      )}
      <main className="stage" aria-label={t.map.sectionAria} ref={stageRef}>
        <MapStage
          pkg={pkg}
          theme={prefs.theme}
          mode={mode}
          product={sel.product}
          date={sel.date}
          region={sel.region}
          corridorIds={view === 'territory' ? corridorIds : null}
          cellId={cellId}
          outlook={olChoice}
          options={options}
          onOptions={setOptions}
          camera={camera}
          divider={divider}
          onDivider={setDivider}
          onSelectRegion={selectRegion}
          onSelectCell={setCellId}
          chromeRoot={chromeRef}
        />
      </main>
      <div className="chrome" ref={chromeRef}>
        <TopBar theme={prefs.theme} locale={prefs.locale} onTheme={onTheme} onLocale={onLocale} compact={compact}>
          {scope}
          {!compact && source}
        </TopBar>
        {compact ? (
          <CompactChrome source={source} legend={legend} timeline={timeline}>
            <BottomSheet
              state={sheet}
              onState={setSheet}
              title={t.tabs[view]}
              viewKey={view}
              peek={
                <>
                  {readout}
                  <Nav view={view} onView={goView} orientation="horizontal" />
                </>
              }
              footer={footer}
            >
              {content}
            </BottomSheet>
          </CompactChrome>
        ) : (
          <>
            <Nav view={view} onView={goView} orientation="vertical" />
            <div className="readout-slot" data-obstruct="top">
              {readout}
            </div>
            <div className="legend-slot">{legend}</div>
            <div className="dock">{timeline}</div>
            <SidePanel
              title={t.tabs[view]}
              open={panelOpen}
              wide={WIDE_VIEWS.includes(view)}
              onToggle={() => {
                setPanelOpen((o) => !o);
                // re-frame once the panel has moved
                window.setTimeout(() => fly(cameraTarget(view, sel.region)), 320);
              }}
              viewKey={view}
              footer={footer}
            >
              {content}
            </SidePanel>
          </>
        )}
      </div>
    </div>
  );
}

function CompactChrome({ source, legend, timeline, children }: { source: ReactNode; legend: ReactNode; timeline: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="mapbar">
        {source}
        <div className="legend-slot">{legend}</div>
      </div>
      <div className="dock">{timeline}</div>
      {children}
    </>
  );
}

function renderView(view: ViewId, p: ViewProps, olChoice: OutlookChoice, onOlChoice: (c: OutlookChoice) => void) {
  switch (view) {
    case 'explore':
      return <ExploreView {...p} />;
    case 'risks':
      return <RisksView {...p} />;
    case 'territory':
      return <CorridorView {...p} />;
    case 'compare':
      return <CompareView {...p} />;
    case 'outlook':
      return <OutlookView {...p} choice={olChoice} onChoice={onOlChoice} />;
    case 'intelligence':
      return <IntelligenceView {...p} />;
    case 'sources':
      return <SourcesView {...p} />;
  }
}
