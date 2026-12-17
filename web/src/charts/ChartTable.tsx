import type { ReactNode } from 'react';
import { useT } from '../i18n';

export interface TableColumn {
  label: string;
  /** right-aligned numeric column */
  num?: boolean;
}

export interface TableSpec {
  caption: string;
  columns: readonly TableColumn[];
  rows: readonly (readonly ReactNode[])[];
  /** index of a row to highlight (the selected date or region) */
  selectedRow?: number;
}

/** "View as table": the same numbers as the chart, for screen readers, keyboard users and exact reading. */
export function ChartTable({ spec }: { spec: TableSpec }) {
  const t = useT();
  return (
    <details className="disclosure chart-table">
      <summary>{t.common.tableToggle}</summary>
      <div className="tablewrap">
        <table className="data">
          <caption className="sr-only">{spec.caption}</caption>
          <thead>
            <tr>
              {spec.columns.map((c) => (
                <th key={c.label} scope="col" className={c.num ? 'num' : undefined}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {spec.rows.map((r, i) => (
              <tr key={i} className={i === spec.selectedRow ? 'sel' : undefined}>
                {r.map((cell, j) =>
                  j === 0 ? (
                    <th key={j} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={j} className={spec.columns[j]?.num ? 'num' : undefined}>
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
