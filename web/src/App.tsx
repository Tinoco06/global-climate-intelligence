import { Component, useEffect, useState, type ReactNode } from 'react';
import type { LoadedPackage } from './types';
import { loadPackage } from './data/loader';
import { IntegrityError } from './data/integrity';
import { usePrefs } from './hooks/usePrefs';
import { I18nProvider, useI18n } from './i18n';
import { Workspace } from './Workspace';

type LoadState =
  | { status: 'loading'; done: number; total: number }
  | { status: 'error'; error: Error }
  | { status: 'ready'; pkg: LoadedPackage };

// One load per page view (React StrictMode runs effects twice in development); progress is shared with every listener.
let pending: Promise<LoadedPackage> | null = null;
let progress: [number, number] = [0, 0];
const listeners = new Set<(done: number, total: number) => void>();
function loadOnce(): Promise<LoadedPackage> {
  pending ??= loadPackage({
    onProgress: (done, total) => {
      progress = [done, total];
      listeners.forEach((l) => l(done, total));
    },
  });
  return pending;
}

function ErrorScreen({ error }: { error: Error }) {
  const { t } = useI18n();
  const ie = error instanceof IntegrityError ? error : null;
  return (
    <main className="boot" role="alert">
      <div className="boot-card">
        <h1 className="boot-title">{t.error.title}</h1>
        <p>{t.error.body}</p>
        <p className="boot-msg" lang="es">
          {error.message}
        </p>
        {ie?.kind === 'checksum' && (
          <dl className="kv">
            <div>
              <dt>{t.error.file}</dt>
              <dd>{ie.path}</dd>
            </div>
            <div>
              <dt>{t.error.expected}</dt>
              <dd className="hash">{ie.expected}</dd>
            </div>
            <div>
              <dt>{t.error.actual}</dt>
              <dd className="hash">{ie.actual}</dd>
            </div>
          </dl>
        )}
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          {t.error.retry}
        </button>
      </div>
    </main>
  );
}

/** The package is fetched and every file checked against its SHA-256 before anything is drawn. */
function LoadingScreen({ done, total }: { done: number; total: number }) {
  const { t } = useI18n();
  const frac = total > 0 ? done / total : 0;
  return (
    <main className="boot" aria-busy="true">
      <div className="boot-card">
        <p className="boot-brand">{t.app.title}</p>
        <h1 className="boot-title">{t.app.subtitle}</h1>
        <p>{t.app.loading}</p>
        <div
          className="boot-progress"
          role="progressbar"
          aria-label={t.app.loading}
          aria-valuemin={0}
          aria-valuemax={Math.max(1, total)}
          aria-valuenow={done}
          aria-valuetext={total > 0 ? t.app.loadingProgress(done, total) : undefined}
        >
          <span style={{ transform: `scaleX(${frac})` }} />
        </div>
        <p className="fineprint num">{total > 0 ? t.app.loadingProgress(done, total) : '\u00a0'}</p>
        <p className="fineprint">{t.app.loadingNote}</p>
      </div>
    </main>
  );
}

/** A render error in the workspace (for instance a malformed package) shows the error screen, not a blank page. */
class WorkspaceBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown): { error: Error } {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  render() {
    return this.state.error ? <ErrorScreen error={this.state.error} /> : this.props.children;
  }
}

export function App() {
  const { prefs, setTheme, setLocale } = usePrefs();
  const [state, setState] = useState<LoadState>(() => ({ status: 'loading', done: progress[0], total: progress[1] }));
  useEffect(() => {
    let alive = true;
    const onProgress = (done: number, total: number) => {
      if (alive) setState((s) => (s.status === 'loading' ? { status: 'loading', done, total } : s));
    };
    listeners.add(onProgress);
    loadOnce().then(
      (pkg) => alive && setState({ status: 'ready', pkg }),
      (error: Error) => alive && setState({ status: 'error', error }),
    );
    return () => {
      alive = false;
      listeners.delete(onProgress);
    };
  }, []);

  return (
    <I18nProvider locale={prefs.locale}>
      {state.status === 'loading' && <LoadingScreen done={state.done} total={state.total} />}
      {state.status === 'error' && <ErrorScreen error={state.error} />}
      {state.status === 'ready' && (
        <WorkspaceBoundary>
          <Workspace pkg={state.pkg} prefs={prefs} onTheme={setTheme} onLocale={setLocale} />
        </WorkspaceBoundary>
      )}
    </I18nProvider>
  );
}
