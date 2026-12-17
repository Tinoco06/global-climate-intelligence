import type { LoadedPackage } from '../types';
import type { Selection, ViewId } from '../state';
import { PRIMARY_VIEWS } from '../state';
import { PRODUCT_IDS } from '../types';
import { formatDateLong, productOf } from '../domain/dates';
import { recordAt } from '../domain/stats';
import { fmtPct } from '../domain/format';
import { productBasis, productTermTagged } from '../domain/products';
import { InfoTip } from './InfoTip';
import { es } from '../i18n/es';

export function SyntheticBanner() {
  return (
    <div className="banner-synthetic" role="alert">
      <strong>{es.banner.synthetic}</strong>
    </div>
  );
}

interface TopBarProps {
  view: ViewId;
  onView: (v: ViewId) => void;
}

/** Institutional bar: identity and the primary navigation. Sources & method sit apart, on the right. */
export function TopBar({ view, onView }: TopBarProps) {
  const onKey = (e: React.KeyboardEvent) => {
    const i = PRIMARY_VIEWS.indexOf(view);
    if (i < 0) return;
    let n = i;
    if (e.key === 'ArrowRight') n = (i + 1) % PRIMARY_VIEWS.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + PRIMARY_VIEWS.length) % PRIMARY_VIEWS.length;
    else return;
    e.preventDefault();
    const next = PRIMARY_VIEWS[n];
    if (next) {
      onView(next);
      requestAnimationFrame(() => document.getElementById(`nav-${next}`)?.focus());
    }
  };
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          GCI
        </span>
        <span className="brand-text">
          <span className="brand-name">{es.app.title}</span>
          <span className="brand-scope">{es.app.subtitle}</span>
        </span>
      </div>
      <nav className="nav" aria-label={es.tabs.aria}>
        <ul className="nav-list" onKeyDown={onKey}>
          {PRIMARY_VIEWS.map((v) => (
            <li key={v}>
              <button
                id={`nav-${v}`}
                type="button"
                className={view === v ? 'nav-item on' : 'nav-item'}
                aria-current={view === v ? 'page' : undefined}
                onClick={() => onView(v)}
              >
                {es.tabs[v]}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <button
        id="nav-sources"
        type="button"
        className={view === 'sources' ? 'nav-aside on' : 'nav-aside'}
        aria-current={view === 'sources' ? 'page' : undefined}
        onClick={() => onView('sources')}
      >
        {es.tabs.sources}
      </button>
    </header>
  );
}

/** First level of the hierarchy: what is happening, in plain words, and the state of the data. */
export function Situation({ pkg, sel }: { pkg: LoadedPackage; sel: Selection }) {
  const { catalog } = pkg;
  const region = catalog.regions.find((r) => r.id === sel.region);
  const name = region?.name ?? sel.region;
  const { record } = recordAt(pkg.stats[sel.product], sel.region, sel.date);
  const share = fmtPct(record?.share_le_minus1 ?? null, 0);
  const validPct = record && record.valid_area_fraction < 0.995 ? fmtPct(record.valid_area_fraction, 0) : null;
  const headline = !share
    ? es.situation.headlineNone(name)
    : region?.level === 'department'
      ? es.situation.headlineDept(share, name)
      : es.situation.headlineCountry(share, name);
  const sources = PRODUCT_IDS.map((id) => ({ id, last: formatDateLong(productOf(catalog, id).coverage.last) }));
  return (
    <div className="situation">
      <div className="situation-main">
        <h1 className="headline">{headline}</h1>
        <p className="headline-basis">
          {es.situation.basis(productBasis(sel.product), productTermTagged(catalog, sel.product), formatDateLong(sel.date))}
          {validPct ? ` ${es.situation.validOnly(validPct)}` : ''}
          <InfoTip id="spi3" />
        </p>
      </div>
      <ul className="status" aria-label={es.situation.statusAria}>
        <li className="status-item status-strong">
          {es.situation.historicalChip}
          <InfoTip id="historical" />
        </li>
        {sources.map((s) => (
          <li key={s.id} className="status-item">
            {es.situation.partialChip(s.last, productTermTagged(catalog, s.id))}
            <InfoTip id="partial" vars={{ fecha: s.last }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Footer({ pkg }: { pkg: LoadedPackage }) {
  return (
    <footer className="appfooter">
      <span>{pkg.catalog.synthetic ? es.footer.synthetic : es.footer.real}</span>
      <span className="footer-pkg">
        {es.header.package} <span className="num">{pkg.manifest.package_id}</span>
      </span>
    </footer>
  );
}
