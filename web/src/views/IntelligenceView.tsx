import { useId, useRef, useState } from 'react';
import type { LoadedPackage, ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import type { Selection } from '../state';
import { TOOL_NAMES, runTool, type AnyToolResult, type ToolCall, type ToolName } from '../assistant/tools';
import { formatDateLong, lastDate, productDates, snapDate } from '../domain/dates';
import { corridorRegions } from '../domain/scope';
import { productText } from '../domain/products';
import { ToolResultCard } from '../components/ToolResultCard';
import { Icon } from '../components/Icon';
import { Section } from '../components/ui';
import { useI18n, type Dict } from '../i18n';
import type { Locale } from '../i18n/locale';
import { nameOf, type ViewProps } from './common';

const NEEDS: Record<ToolName, { product: boolean; region: boolean; date: boolean }> = {
  get_catalog: { product: false, region: false, date: false },
  list_regions: { product: false, region: false, date: false },
  get_region_stats: { product: true, region: true, date: true },
  get_region_timeseries: { product: true, region: true, date: false },
  compare_products: { product: false, region: true, date: true },
  rank_regions: { product: true, region: false, date: true },
  explain_indicator: { product: true, region: false, date: false },
  get_limitations: { product: false, region: false, date: false },
};

type QuestionId = keyof Dict['assistant']['questions'];
const QUESTIONS: readonly QuestionId[] = ['south', 'driest', 'chva', 'outlook', 'sources'];

interface Entry {
  id: number;
  result: AnyToolResult;
  args: string;
}

interface Batch {
  id: number;
  /** the example question this batch answers with verified data, or null for a direct query */
  question: QuestionId | null;
  entries: Entry[];
}

/**
 * The verified-data calls behind each example question. They read the package only: no text is generated and
 * no analysis is invented. The outlook question has no data call here; it points to the Outlook view.
 */
function callsFor(q: QuestionId, pkg: LoadedPackage, sel: Selection): ToolCall[] {
  const corridor = corridorRegions(pkg.catalog).map((r) => r.id);
  const common = pkg.catalog.common_period.dates;
  const commonDate = snapDate(common, sel.date).date;
  switch (q) {
    case 'south':
      return corridor.map((region) => ({ tool: 'get_region_stats', product: sel.product, region, date: sel.date }));
    case 'driest':
      return [{ tool: 'rank_regions', product: sel.product, date: sel.date }];
    case 'chva':
      return corridor.map((region) => ({ tool: 'get_region_timeseries', product: sel.product, region }));
    case 'outlook':
      return [];
    case 'sources':
      return [
        ...PRODUCT_IDS.map((product): ToolCall => ({ tool: 'explain_indicator', product })),
        { tool: 'compare_products', region: sel.region, date: commonDate },
      ];
  }
}

function argsLabel(pkg: LoadedPackage, call: ToolCall, t: Dict, locale: Locale): string {
  const parts = [
    call.product === 'spc03' || call.product === 'spa03' ? productText(pkg.catalog, call.product, locale) : null,
    call.region ? nameOf(pkg, call.region) : null,
    call.date ? formatDateLong(call.date, locale) : null,
  ].filter(Boolean);
  return parts.join(', ') || t.assistant.noArgs;
}

/**
 * Research workspace. The language model is not connected in this version (ADR-0016): the composer is shown
 * disabled and says so. Example questions open the verified data that would ground an answer, with evidence.
 */
export function IntelligenceView({ pkg, sel, onView }: ViewProps) {
  const { t, locale } = useI18n();
  const uid = useId().replace(/:/g, '');
  const [batches, setBatches] = useState<Batch[]>([]);
  const counter = useRef(1);
  const [tool, setTool] = useState<ToolName>('get_region_stats');
  const [product, setProduct] = useState<ProductId>(sel.product);
  const [region, setRegion] = useState(sel.region);
  const [date, setDate] = useState(sel.date);
  const needs = NEEDS[tool];
  const dateOptions = tool === 'compare_products' ? pkg.catalog.common_period.dates : productDates(pkg.catalog, product);
  const effectiveDate = dateOptions.includes(date) ? date : (lastDate(dateOptions) ?? date);

  const run = (question: QuestionId | null, calls: readonly ToolCall[]) => {
    const entries = calls.map((call) => ({ id: counter.current++, result: runTool(pkg, call), args: argsLabel(pkg, call, t, locale) }));
    setBatches((b) => [{ id: counter.current++, question, entries }, ...b]);
  };

  const runForm = () => {
    run(null, [
      {
        tool,
        ...(needs.product ? { product } : {}),
        ...(needs.region ? { region } : {}),
        ...(needs.date ? { date: effectiveDate } : {}),
      },
    ]);
  };

  return (
    <div className="view">
      <header className="view-head">
        <h3 className="view-title">{t.assistant.title}</h3>
        <p className="view-sub">{t.assistant.intro}</p>
      </header>

      <form className="composer" aria-describedby={`${uid}-off`} onSubmit={(e) => e.preventDefault()}>
        <label htmlFor={`${uid}-q`} className="field-label">
          {t.assistant.composerLabel}
        </label>
        <div className="composer-box">
          <textarea id={`${uid}-q`} rows={2} disabled placeholder={t.assistant.composerPlaceholder} />
          <button type="submit" className="btn btn-primary" disabled>
            <Icon name="send" className="icon icon-sm" />
            {t.assistant.send}
          </button>
        </div>
        <p id={`${uid}-off`} className="composer-off">
          <span className="chip chip-offline">
            <Icon name="offline" className="icon icon-sm" />
            {t.assistant.offline}
          </span>
          <span>{t.assistant.composerOff}</span>
        </p>
        <div className="composer-context">
          <span className="fineprint">{t.assistant.contextTitle}</span>
          <ul className="context-chips">
            <li className="chip">{nameOf(pkg, sel.region)}</li>
            <li className="chip">{productText(pkg.catalog, sel.product, locale)}</li>
            <li className="chip">{formatDateLong(sel.date, locale)}</li>
          </ul>
          <span className="fineprint">{t.assistant.contextChange}</span>
        </div>
      </form>

      <Section title={t.assistant.suggestionsTitle} id="ai-suggest">
        <p className="fineprint">{t.assistant.suggestionsNote}</p>
        <ul className="suggestions">
          {QUESTIONS.map((q) => (
            <li key={q}>
              <button type="button" className="suggestion" onClick={() => run(q, callsFor(q, pkg, sel))}>
                {t.assistant.questions[q]}
              </button>
            </li>
          ))}
        </ul>
      </Section>

      <div className="results" aria-live="polite">
        {batches.length === 0 && <p className="fineprint">{t.assistant.empty}</p>}
        {batches.map((b) => (
          <section key={b.id} className="result-batch" aria-label={b.question ? t.assistant.evidenceFor(t.assistant.questions[b.question]) : t.assistant.dataTitle}>
            {b.question && <p className="result-q">{t.assistant.evidenceFor(t.assistant.questions[b.question])}</p>}
            {b.question === 'outlook' && (
              <p className="note note-forecast">
                <span>{t.assistant.outlookLink}</span>
                <button type="button" className="btn btn-quiet" onClick={() => onView('outlook')}>
                  {t.assistant.openOutlook}
                </button>
              </p>
            )}
            {b.entries.map((e) => (
              <ToolResultCard key={e.id} result={e.result} argsLabel={e.args} catalog={pkg.catalog} />
            ))}
          </section>
        ))}
        {batches.length > 0 && (
          <button type="button" className="btn btn-quiet" onClick={() => setBatches([])}>
            {t.assistant.clear}
          </button>
        )}
      </div>

      <details className="disclosure tools-adv">
        <summary>{t.assistant.dataTitle}</summary>
        <p className="fineprint">{t.assistant.dataIntro}</p>
        <form
          className="toolform"
          onSubmit={(e) => {
            e.preventDefault();
            runForm();
          }}
        >
          <div className="field">
            <label className="field-label" htmlFor={`${uid}-tool`}>
              {t.assistant.tool}
            </label>
            <select id={`${uid}-tool`} value={tool} onChange={(e) => setTool(e.target.value as ToolName)}>
              {TOOL_NAMES.map((n) => (
                <option key={n} value={n}>
                  {t.assistant.toolLabels[n]}
                </option>
              ))}
            </select>
            <span className="fineprint">{t.assistant.toolHelp[tool]}</span>
          </div>
          {needs.product && (
            <div className="field">
              <label className="field-label" htmlFor={`${uid}-product`}>
                {t.controls.product}
              </label>
              <select id={`${uid}-product`} value={product} onChange={(e) => setProduct(e.target.value as ProductId)}>
                {PRODUCT_IDS.map((p) => (
                  <option key={p} value={p}>
                    {productText(pkg.catalog, p, locale)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {needs.region && (
            <div className="field">
              <label className="field-label" htmlFor={`${uid}-region`}>
                {t.controls.region}
              </label>
              <select id={`${uid}-region`} value={region} onChange={(e) => setRegion(e.target.value)}>
                {pkg.catalog.regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {needs.date && (
            <div className="field">
              <label className="field-label" htmlFor={`${uid}-date`}>
                {t.controls.date}
              </label>
              <select id={`${uid}-date`} value={effectiveDate} onChange={(e) => setDate(e.target.value)}>
                {dateOptions.map((d) => (
                  <option key={d} value={d}>
                    {formatDateLong(d, locale)}
                  </option>
                ))}
              </select>
              {tool === 'compare_products' && <span className="fineprint">{t.assistant.commonOnly}</span>}
            </div>
          )}
          <button type="submit" className="btn btn-primary">
            {t.assistant.run}
          </button>
        </form>
      </details>

      <Section title={t.assistant.aiTitle} id="ai-status">
        <p className="lead-strong">{t.assistant.aiNotConfigured}</p>
        <p className="fineprint">{t.assistant.aiPlan}</p>
      </Section>

      <Section title={t.assistant.recTitle} id="ai-rec">
        <p className="fineprint">{t.assistant.recBody}</p>
      </Section>
    </div>
  );
}
