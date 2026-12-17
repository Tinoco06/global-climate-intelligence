import { useCallback, useEffect, useRef, useState } from 'react';
import type { LoadedPackage, ProductId } from './types';
import { loadPackage } from './data/loader';
import { IntegrityError } from './data/integrity';
import { WIDE_VIEWS, type Selection, type ViewId } from './state';
import { formatDateLong, productDates, snapDate } from './domain/dates';
import { Footer, Situation, SyntheticBanner, TopBar } from './components/Header';
import { Controls } from './components/Controls';
import { MapView } from './components/MapView';
import { DekadRibbon } from './components/DekadRibbon';
import { ExploreTab } from './tabs/ExploreTab';
import { TerritoryTab } from './tabs/TerritoryTab';
import { CompareTab } from './tabs/CompareTab';
import { AssistantTab } from './tabs/AssistantTab';
import { RisksTab } from './tabs/RisksTab';
import type { OutlookChoice } from './tabs/OutlookTab';
import { OutlookTab } from './tabs/OutlookTab';
import { SourcesTab } from './tabs/SourcesTab';
import { productText } from './domain/products';
import { es } from './i18n/es';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; error: Error }
  | { status: 'ready'; pkg: LoadedPackage };

function ErrorScreen({ error }: { error: Error }) {
  const ie = error instanceof IntegrityError ? error : null;
  return (
    <main className="fatal" role="alert">
      <h1>{es.error.title}</h1>
      <p>{es.error.body}</p>
      <p className="fatal-msg">{error.message}</p>
      {ie?.kind === 'checksum' && (
        <dl className="kv">
          <div>
            <dt>{es.error.file}</dt>
            <dd>{ie.path}</dd>
          </div>
          <div>
            <dt>{es.error.expected}</dt>
            <dd className="hash">{ie.expected}</dd>
          </div>
          <div>
            <dt>{es.error.actual}</dt>
            <dd className="hash">{ie.actual}</dd>
          </div>
        </dl>
      )}
      <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
        {es.error.retry}
      </button>
    </main>
  );
}

// One load per page view (React StrictMode runs effects twice in development).
let pending: Promise<LoadedPackage> | null = null;
function loadOnce(): Promise<LoadedPackage> {
  pending ??= loadPackage();
  return pending;
}

export function App() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  useEffect(() => {
    let alive = true;
    loadOnce().then(
      (pkg) => alive && setState({ status: 'ready', pkg }),
      (error: Error) => alive && setState({ status: 'error', error }),
    );
    return () => {
      alive = false;
    };
  }, []);

  if (state.status === 'loading') {
    return (
      <main className="fatal" aria-busy="true">
        <h1>{es.app.title}</h1>
        <p>{es.app.loading}</p>
      </main>
    );
  }
  if (state.status === 'error') return <ErrorScreen error={state.error} />;
  return <Workspace pkg={state.pkg} />;
}

function Workspace({ pkg }: { pkg: LoadedPackage }) {
  const { catalog } = pkg;
  const [sel, setSel] = useState<Selection>(() => {
    const dates = productDates(catalog, 'spc03');
    return { product: 'spc03', date: dates[dates.length - 1] ?? '', region: 'HN' };
  });
  const [view, setView] = useState<ViewId>('explore');
  const [olChoice, setOlChoice] = useState<OutlookChoice>({ source: 'iri', variable: 'precip' });
  const [cellId, setCellId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fit, setFit] = useState({ region: 'HN', n: 0 });
  const fitN = useRef(0);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const setProduct = (p: ProductId) => {
    if (p === sel.product) return;
    const snap = snapDate(productDates(catalog, p), sel.date);
    setNotice(
      snap.snapped
        ? es.controls.snapNotice(productText(catalog, p), formatDateLong(sel.date), formatDateLong(snap.date))
        : null,
    );
    setSel({ ...sel, product: p, date: snap.date });
    setCellId(null);
  };
  const setDate = useCallback((date: string) => {
    setNotice(null);
    setSel((s) => ({ ...s, date }));
  }, []);
  const setRegionUi = useCallback((region: string) => {
    setSel((s) => ({ ...s, region }));
    fitN.current += 1;
    setFit({ region, n: fitN.current });
  }, []);
  const setRegionMap = useCallback((region: string) => setSel((s) => ({ ...s, region })), []);
  const goView = useCallback((v: ViewId) => {
    setView(v);
    panelRef.current?.scrollTo({ top: 0 });
  }, []);

  const wide = WIDE_VIEWS.includes(view);

  return (
    <div className="app">
      {catalog.synthetic && <SyntheticBanner />}
      <TopBar view={view} onView={goView} />
      <section className="band" aria-label={es.situation.aria}>
        <Situation pkg={pkg} sel={sel} />
        <Controls pkg={pkg} sel={sel} notice={notice} onProduct={setProduct} onDate={setDate} onRegion={setRegionUi} />
      </section>
      <main className={wide ? 'workspace wide' : 'workspace'}>
        <section className="mapcol" aria-label={es.map.sectionAria}>
          <MapView
            pkg={pkg}
            product={sel.product}
            date={sel.date}
            region={sel.region}
            cellId={cellId}
            fitRequest={fit}
            onSelectRegion={setRegionMap}
            onSelectCell={setCellId}
            outlook={view === 'outlook' && pkg.outlook ? olChoice : null}
          />
          <DekadRibbon year={catalog.year} available={productDates(catalog, sel.product)} selected={sel.date} onSelect={setDate} />
        </section>
        <aside className="panel" aria-label={es.tabs.panelAria} ref={panelRef} tabIndex={-1}>
          {view === 'explore' && (
            <ExploreTab pkg={pkg} sel={sel} onDate={setDate} onRegion={setRegionUi} onSeeRisks={() => goView('risks')} />
          )}
          {view === 'risks' && <RisksTab pkg={pkg} sel={sel} onRegion={setRegionUi} onProduct={setProduct} />}
          {view === 'territory' && <TerritoryTab pkg={pkg} sel={sel} onRegion={setRegionUi} />}
          {view === 'compare' && <CompareTab pkg={pkg} sel={sel} onDate={setDate} />}
          {view === 'outlook' && <OutlookTab pkg={pkg} sel={sel} choice={olChoice} onChoice={setOlChoice} />}
          {view === 'intelligence' && <AssistantTab pkg={pkg} sel={sel} />}
          {view === 'sources' && <SourcesTab pkg={pkg} />}
        </aside>
      </main>
      <Footer pkg={pkg} />
    </div>
  );
}
