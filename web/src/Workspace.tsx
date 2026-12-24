import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type MouseEvent } from 'react';
import type { LoadedBase, LoadedPackage, ProductId, YearData } from './types';
import { PRODUCT_IDS } from './types';
import type { Selection, ViewId } from './state';
import { WIDE_VIEWS } from './state';
import { clearCenterFraction } from './map/geometry';
import { browserStore, type Prefs, type Theme } from './prefs';
import type { Locale } from './i18n/locale';
import { formatDateLong, formatDayMonth } from './domain/dates';
import { yearView } from './domain/yearView';
import { forecastWindow, resolveChoice, seasonOf } from './domain/outlook';
import { yearOptions } from './domain/years';
import type { YearStore } from './data/years';
import { recordAt } from './domain/stats';
import { corridorRegions, scopeOf } from './domain/scope';
import { peakDeficit, playbackStepMs, stripesFor, type PlaybackSpeed } from './domain/timeline';
import { fmtPct } from './domain/format';
import { productPlain, productTerm, productText } from './domain/products';
import { COMPACT_QUERY, useMediaQuery } from './hooks/useMediaQuery';
import { useMagneticField } from './hooks/useMagnetic';
import { usePlayback } from './hooks/usePlayback';
import { useI18n } from './i18n';
import { MapStage, type CameraRequest, type MapOptions } from './map/MapStage';
import { OutlookLegend, SpiLegend } from './map/Legends';
import { HoverStore } from './map/hover';
import { readMapOptions, writeMapOptions } from './map/options';
import type { MapView } from './map/types';
import { dateFadeMs } from './motion';
import { TopBar } from './shell/TopBar';
import { ScopeSwitch } from './shell/ScopeSwitch';
import { MonitorTabs, Nav } from './shell/Nav';
import { isMonitorView, rememberTab, sectionOf, viewOnEnter, type MonitorView, type SectionId } from './shell/sections';
import { BottomSheet, SidePanel, type SheetState } from './shell/Panel';
import { ReadoutSlot } from './shell/ReadoutSlot';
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
import { HistoryView, type HistoryViewProps } from './views/HistoryView';
import {
  cameraTarget,
  initialSelection,
  mapModeFor,
  selectionForProduct,
  selectionForView,
  selectionForPick,
  selectionForYear,
  timelineDates,
  timelineSources,
  viewAfterRegion,
} from './workspaceRules';

interface Props {
  /** the 2.x package as loaded at start (everything but the other years) */
  base: LoadedBase;
  /** brings the other years on demand, each file verified before use */
  store: YearStore;
  prefs: Prefs;
  onTheme: (t: Theme) => void;
  onLocale: (l: Locale) => void;
}

/** Length of the one-off opening of the interface, ms: the map lands first, then the instruments around it. */
const INTRO_MS = 2400;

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
export function Workspace({ base, store, prefs, onTheme, onLocale }: Props) {
  const { t, locale } = useI18n();
  // The year shown: its data, and from them the one-year view every analysis view and the map read (domain/yearView.ts)
  const [yearData, setYearData] = useState<YearData>(base.initial);
  const pkg = useMemo(() => yearView(base, yearData), [base, yearData]);
  const { catalog } = pkg;
  const [loadingYear, setLoadingYear] = useState<number | null>(null);
  // a file of another year that fails verification stops the app, as at start: the error screen (App.tsx)
  const [fatal, setFatal] = useState<Error | null>(null);
  if (fatal) throw fatal;
  const compact = useMediaQuery(COMPACT_QUERY);
  const chromeRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  // the round controls lean a few pixels towards a mouse over them: one listener for the whole page
  useMagneticField();

  const [sel, setSel] = useState<Selection>(() => initialSelection(catalog));
  const [view, setView] = useState<ViewId>('explore');
  // the Monitoring tab shown last: Monitoring reopens on it (sections.ts)
  const [tab, setTab] = useState<MonitorView>('risks');
  // the outlook the reader chose: the season starts at the package's default and stays valid for the package shown
  const [olRaw, setOlChoice] = useState<OutlookChoice>(() => ({ source: 'iri', variable: 'precip', target: pkg.outlook?.default_target ?? '' }));
  const olChoice = useMemo(() => resolveChoice(olRaw, pkg.outlook), [olRaw, pkg.outlook]);
  const [cellId, setCellId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [camera, setCamera] = useState<CameraRequest>({ target: 'HN', n: 0 });
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [divider, setDivider] = useState(0.5);
  const [options, setOptionsState] = useState<MapOptions>(() => readMapOptions(browserStore()));
  const [hover] = useState(() => new HoverStore());
  const [intro, setIntro] = useState(true);
  const [mapReady, setMapReady] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [sheet, setSheet] = useState<SheetState>('peek');

  const fly = useCallback((target: string) => setCamera((c) => ({ target, n: c.n + 1 })), []);
  // how the map looks is a preference of the reader: it is kept between visits, like the theme
  const setOptions = useCallback((o: MapOptions) => {
    setOptionsState(o);
    writeMapOptions(browserStore(), o);
  }, []);
  // the opening plays once per visit, from the moment the map is ready: the class goes away and nothing replays it
  const startOpening = useCallback(() => setMapReady(true), []);
  useEffect(() => {
    if (!mapReady) return;
    const id = window.setTimeout(() => setIntro(false), INTRO_MS);
    return () => window.clearTimeout(id);
  }, [mapReady]);

  // The compare divider starts in the middle of the map the chrome leaves clear: from the rail (the dock may run
  // under it) to the dock's right end, which stops at the panel. Neither side is animated, so both are measured once
  // the new layout is committed.
  const centerDivider = useCallback(() => {
    window.requestAnimationFrame(() => {
      const dock = chromeRef.current?.querySelector<HTMLElement>('.dock');
      const rail = chromeRef.current?.querySelector<HTMLElement>('.nav-vertical');
      const stage = stageRef.current;
      if (!dock || !stage) return;
      const d = dock.getBoundingClientRect();
      const left = Math.max(d.left, rail?.getBoundingClientRect().right ?? d.left);
      setDivider(clearCenterFraction(stage.getBoundingClientRect(), { left, right: d.right }));
    });
  }, []);
  const yearOpts = useMemo(() => yearOptions(base.catalog), [base.catalog]);
  const corridorIds = useMemo(() => corridorRegions(catalog).map((r) => r.id), [catalog]);
  const mode = mapModeFor(view, pkg.outlook !== null);
  const mapView = useMemo<MapView>(() => ({ mode, product: sel.product, date: sel.date, outlook: olChoice }), [mode, sel.product, sel.date, olChoice]);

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

  // ---- year: the latest values are read inside the promise that brings the year in
  const latest = useRef({ sel, view, t, locale, year: yearData.year });
  latest.current = { sel, view, t, locale, year: yearData.year };
  const yearRequest = useRef(0);
  // `date` is a cell picked in the history matrix: its exact date is kept when the year has it
  const goYear = useCallback(
    (year: number, date?: string) => {
      const request = ++yearRequest.current;
      setPlaying(false);
      if (year === latest.current.year) {
        setLoadingYear(null);
        if (date) {
          setNotice(null);
          setSel((s) => (s.date === date ? s : { ...s, date }));
        }
        return;
      }
      setLoadingYear(year);
      store.getYear(year).then(
        (data) => {
          if (request !== yearRequest.current) return; // another year was chosen meanwhile
          const { sel: cur, view: v, t: tt, locale: loc } = latest.current;
          const next = yearView(base, data);
          const pick = date ? selectionForPick(next.catalog, v, cur, year, date) : selectionForYear(next.catalog, v, cur, year);
          setYearData(data);
          setSel(pick.sel);
          setNotice(
            pick.kept ? null : tt.years.snapNotice(productText(next.catalog, cur.product, loc), year, formatDayMonth(`${year}${cur.date.slice(4)}`, loc), formatDateLong(pick.sel.date, loc)),
          );
          setLoadingYear(null);
        },
        (e: unknown) => {
          if (request === yearRequest.current) setFatal(e instanceof Error ? e : new Error(String(e)));
        },
      );
    },
    [base, store],
  );
  const setYear = useCallback((year: number) => goYear(year), [goYear]);
  const pickDate = useCallback((year: number, date: string) => goYear(year, date), [goYear]);

  const goView = useCallback(
    (v: ViewId) => {
      if (v === view) return;
      if (v === 'outlook') setPlaying(false);
      setSel((s) => selectionForView(catalog, v, s));
      setView(v);
      setTab((last) => rememberTab(last, v));
      if (v === 'compare') centerDivider();
      if (v === 'territory' || view === 'territory') fly(cameraTarget(v, sel.region));
      if (compact && sheet === 'peek') setSheet('half');
    },
    [catalog, view, sel.region, fly, centerDivider, compact, sheet],
  );
  const section = sectionOf(view);
  const goSection = useCallback((s: SectionId) => goView(viewOnEnter(view, s, tab)), [goView, view, tab]);

  // ---- timeline: rows, markers and playback over the available dates only
  const dates = useMemo(() => timelineDates(catalog, view, sel.product), [catalog, view, sel.product]);
  const sources = timelineSources(catalog, view, sel);
  const rows: TimelineRow[] = useMemo(
    () =>
      sources.map((s) => ({
        id: s.id,
        label: view === 'compare' ? productTerm(s.product) : (catalog.regions.find((r) => r.id === s.region)?.name ?? s.region),
        stripes: stripesFor(pkg.stats[s.product], s.region),
        shareAt: (d: string) => recordAt(pkg.stats[s.product], s.region, d).record?.share_le_minus1 ?? null,
      })),
    // sources is derived from these inputs
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pkg, catalog, view, sel.product, sel.region],
  );
  // one peak marker only when a single row is drawn: with two rows it would belong to one of them, unnamed
  const only = sources.length === 1 ? sources[0] : undefined;
  const peak = only ? peakDeficit(pkg.stats[only.product], only.region) : null;
  const markers: TimelineMarker[] = peak ? [{ date: peak.date, kind: 'peak', label: t.timeline.peak(fmtPct(peak.share, 0) ?? '', formatDateLong(peak.date, locale)) }] : [];
  const season = seasonOf(pkg.outlook, olChoice.target);
  const forecast = mode === 'outlook' && season ? forecastWindow(season, locale, t.timeline.forecastWindow) : null;
  const note = view === 'compare' ? t.timeline.commonPeriod : forecast ? t.timeline.forecastNote : undefined;

  usePlayback({ dates, selected: sel.date, playing, speed, onSelect: setDate, onStop: () => setPlaying(false) });

  // ---- panel: re-frame the map once the panel has moved. A pending re-frame belongs to the view and region it was
  // scheduled for, so any change of either cancels it rather than letting it override the newer camera flight.
  const reframeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(reframeTimer.current), [view, sel.region]);
  const reframeSoon = () => {
    window.clearTimeout(reframeTimer.current);
    reframeTimer.current = window.setTimeout(() => fly(cameraTarget(view, sel.region)), 320);
  };
  const togglePanel = () => {
    setPanelOpen((o) => !o);
    reframeSoon();
  };
  // the panel body is inert while the side panel is closed or the sheet only peeks: open it, then move focus there
  const skipToPanel = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (compact) {
      if (sheet === 'peek') setSheet('half');
    } else if (!panelOpen) {
      setPanelOpen(true);
      reframeSoon();
    }
    window.requestAnimationFrame(() => document.getElementById('panel-body')?.focus());
  };

  // ---- views
  const viewProps: ViewProps = { pkg, sel, onDate: setDate, onRegion: selectRegion, onProduct: setProduct, onView: goView, outlookTarget: olChoice.target };
  const patchOlChoice = (patch: Partial<OutlookChoice>) => setOlChoice((prev) => ({ ...prev, ...patch }));
  const body = renderView(view, viewProps, olChoice, patchOlChoice, { store, onPick: pickDate, onFatal: setFatal });
  const content = isMonitorView(view) ? (
    <MonitorTabs view={view} onView={goView}>
      {body}
    </MonitorTabs>
  ) : (
    body
  );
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
  const legend =
    mode === 'outlook' ? (
      <OutlookLegend variable={olChoice.variable} />
    ) : (
      <SpiLegend pkg={pkg} view={mapView} options={options} hover={hover} />
    );
  const timeline = (
    <Timeline
      year={catalog.year}
      dates={dates}
      selected={sel.date}
      onSelect={setDate}
      rows={rows}
      legend={catalog.legend}
      playing={playing}
      onPlaying={setPlaying}
      speed={speed}
      onSpeed={setSpeed}
      markers={markers}
      forecast={forecast}
      note={note}
      compact={compact}
      years={{ options: yearOpts, value: catalog.year, loading: loadingYear, onChange: setYear }}
    />
  );

  return (
    <div
      className={`app${intro ? ' is-intro' : ''}${compact ? ' is-compact' : ''}${mode === 'outlook' ? ' is-forecast' : ''}${WIDE_VIEWS.includes(view) ? ' is-wide' : ''}${panelOpen || compact ? '' : ' is-panel-closed'}`}
      data-view={view}
    >
      <a className="skip" href="#panel-body" onClick={skipToPanel}>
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
          dateFade={dateFadeMs(playing ? playbackStepMs(speed) : null)}
          hover={hover}
          chromeRoot={chromeRef}
          onReady={startOpening}
        />
      </main>
      <div className="chrome" ref={chromeRef}>
        <TopBar theme={prefs.theme} locale={prefs.locale} onTheme={onTheme} onLocale={onLocale} compact={compact} pulseKey={playing ? undefined : `${sel.product}|${sel.date}`}>
          {scope}
          {!compact && (
            <>
              <span className="toolbar-sep" aria-hidden="true" />
              {source}
            </>
          )}
        </TopBar>
        {compact ? (
          <CompactChrome source={source} legend={legend} timeline={timeline}>
            <BottomSheet
              state={sheet}
              onState={setSheet}
              title={t.tabs[section]}
              viewKey={view}
              peek={
                <>
                  {readout}
                  <Nav section={section} onSection={goSection} orientation="horizontal" />
                </>
              }
              footer={footer}
            >
              {content}
            </BottomSheet>
          </CompactChrome>
        ) : (
          <>
            <Nav section={section} onSection={goSection} orientation="vertical" />
            <ReadoutSlot layoutKey={`${view}:${panelOpen ? 'open' : 'closed'}`}>{readout}</ReadoutSlot>
            <div className="legend-slot">{legend}</div>
            <div className="dock">{timeline}</div>
            <SidePanel
              title={t.tabs[section]}
              open={panelOpen}
              wide={WIDE_VIEWS.includes(view)}
              onToggle={togglePanel}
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
  // the map tools sit under this bar: its height changes with the legend (the outlook legend is taller than SPI's)
  const bar = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = bar.current;
    const app = el?.closest<HTMLElement>('.app');
    if (!el || !app) return;
    const ro = new ResizeObserver(() => app.style.setProperty('--mapbar-h', `${Math.ceil(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      app.style.removeProperty('--mapbar-h');
    };
  }, []);
  return (
    <>
      <div className="mapbar" ref={bar}>
        {source}
        <div className="legend-slot">{legend}</div>
      </div>
      <div className="dock">{timeline}</div>
      {children}
    </>
  );
}

function renderView(
  view: ViewId,
  p: ViewProps,
  olChoice: OutlookChoice,
  onOlChoice: (patch: Partial<OutlookChoice>) => void,
  history: Pick<HistoryViewProps, 'store' | 'onPick' | 'onFatal'>,
) {
  switch (view) {
    case 'explore':
      return <ExploreView {...p} />;
    case 'risks':
      return <RisksView {...p} />;
    case 'territory':
      return <CorridorView {...p} />;
    case 'compare':
      return <CompareView {...p} />;
    case 'history':
      return <HistoryView {...p} {...history} />;
    case 'outlook':
      return <OutlookView {...p} choice={olChoice} onChoice={onOlChoice} store={history.store} onFatal={history.onFatal} />;
    case 'intelligence':
      return <IntelligenceView {...p} />;
    case 'sources':
      return <SourcesView {...p} />;
  }
}
