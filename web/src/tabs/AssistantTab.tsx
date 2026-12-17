import { useState } from 'react';
import type { LoadedPackage, ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import type { Selection } from '../state';
import { TOOL_NAMES, runTool, type AnyToolResult, type ToolName } from '../assistant/tools';
import { formatDateLong, productDates } from '../domain/dates';
import { productText } from '../domain/products';
import { ToolResultCard } from '../components/ToolResultCard';
import { Section } from '../components/ui';
import { es } from '../i18n/es';

interface Props {
  pkg: LoadedPackage;
  sel: Selection;
}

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

interface Entry {
  id: number;
  result: AnyToolResult;
  args: string;
}

export function AssistantTab({ pkg, sel }: Props) {
  const [tool, setTool] = useState<ToolName>('get_region_stats');
  const [product, setProduct] = useState<ProductId>(sel.product);
  const [region, setRegion] = useState(sel.region);
  const [date, setDate] = useState(sel.date);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [counter, setCounter] = useState(1);
  const needs = NEEDS[tool];
  const dateOptions = tool === 'compare_products' ? pkg.catalog.common_period.dates : productDates(pkg.catalog, product);
  const effectiveDate = dateOptions.includes(date) ? date : (dateOptions[dateOptions.length - 1] ?? date);

  const run = () => {
    const call = {
      tool,
      ...(needs.product ? { product } : {}),
      ...(needs.region ? { region } : {}),
      ...(needs.date ? { date: effectiveDate } : {}),
    };
    const result = runTool(pkg, call);
    const regionName = pkg.catalog.regions.find((r) => r.id === call.region)?.name ?? call.region;
    const args =
      [call.product ? productText(pkg.catalog, call.product) : null, regionName, call.date ? formatDateLong(call.date) : null].filter(Boolean).join(', ') ||
      es.assistant.noArgs;
    setEntries((e) => [{ id: counter, result, args }, ...e]);
    setCounter((c) => c + 1);
  };

  return (
    <div className="tab-body">
      <header className="tab-head">
        <h2>{es.assistant.title}</h2>
        <p className="muted">{es.assistant.intro}</p>
      </header>

      <Section title={es.assistant.dataTitle} id="a-data">
        <form
          className="toolform"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          <div className="field">
            <label htmlFor="a-tool">{es.assistant.tool}</label>
            <select id="a-tool" value={tool} onChange={(e) => setTool(e.target.value as ToolName)}>
              {TOOL_NAMES.map((t) => (
                <option key={t} value={t}>
                  {es.assistant.toolLabels[t]}
                </option>
              ))}
            </select>
            <span className="muted small">{es.assistant.toolHelp[tool]}</span>
          </div>
          {needs.product && (
            <div className="field">
              <label htmlFor="a-product">{es.controls.product}</label>
              <select id="a-product" value={product} onChange={(e) => setProduct(e.target.value as ProductId)}>
                {PRODUCT_IDS.map((p) => (
                  <option key={p} value={p}>
                    {productText(pkg.catalog, p)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {needs.region && (
            <div className="field">
              <label htmlFor="a-region">{es.controls.region}</label>
              <select id="a-region" value={region} onChange={(e) => setRegion(e.target.value)}>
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
              <label htmlFor="a-date">{es.controls.date}</label>
              <select id="a-date" value={effectiveDate} onChange={(e) => setDate(e.target.value)}>
                {dateOptions.map((d) => (
                  <option key={d} value={d}>
                    {formatDateLong(d)}
                  </option>
                ))}
              </select>
              {tool === 'compare_products' && <span className="muted small">{es.assistant.commonOnly}</span>}
            </div>
          )}
          <div className="field actions">
            <button type="submit" className="btn btn-primary">
              {es.assistant.run}
            </button>
            <button type="button" className="btn" onClick={() => setEntries([])} disabled={entries.length === 0}>
              {es.assistant.clear}
            </button>
          </div>
        </form>
        <div className="toolresults" aria-live="polite">
          {entries.length === 0 && <p className="muted">{es.assistant.empty}</p>}
          {entries.map((e) => (
            <ToolResultCard key={e.id} result={e.result} argsLabel={e.args} catalog={pkg.catalog} />
          ))}
        </div>
      </Section>

      <section className="block block-ai" aria-labelledby="a-ai">
        <h3 id="a-ai" className="block-title">
          {es.assistant.aiTitle}
        </h3>
        <p>
          <strong>{es.assistant.aiNotConfigured}</strong>
        </p>
        <p className="muted">{es.assistant.aiPlan}</p>
      </section>

      <section className="block block-rec" aria-labelledby="a-rec">
        <h3 id="a-rec" className="block-title">
          {es.assistant.recTitle}
        </h3>
        <p>{es.assistant.recBody}</p>
      </section>
    </div>
  );
}
