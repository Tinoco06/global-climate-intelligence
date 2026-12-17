import type { ReactNode } from 'react';
import type { Legend, StatsRecord, StatsRegion } from '../types';
import { fmtNum, fmtPct } from '../domain/format';
import { CoarseWarning, Labeled, ValueWithClass, Warning } from './ui';
import { es } from '../i18n/es';
import { glossary } from '../i18n/glossary';

interface Props {
  record: StatsRecord | null;
  region: StatsRegion | null;
  legend: Legend;
  compact?: boolean;
}

export function StatsCard({ record, region, legend, compact }: Props) {
  if (!record || !region) {
    return <Warning tone="info">{es.common.noDataRecord}</Warning>;
  }
  const rows: { key: string; label: ReactNode; value: ReactNode }[] = [
    { key: 'min', label: es.stats.min, value: <span className="num">{fmtNum(record.min) ?? es.common.noData}</span> },
    { key: 'max', label: es.stats.max, value: <span className="num">{fmtNum(record.max) ?? es.common.noData}</span> },
    {
      key: 's1',
      label: <Labeled text={es.stats.shareLe1} tip="shareDry" />,
      value: <span className="num">{fmtPct(record.share_le_minus1) ?? es.common.noData}</span>,
    },
    {
      key: 's2',
      label: <Labeled text={es.stats.shareLe2} tip="shareExtreme" />,
      value: <span className="num">{fmtPct(record.share_le_minus2) ?? es.common.noData}</span>,
    },
    {
      key: 'va',
      label: <Labeled text={es.stats.validArea} tip="validArea" />,
      value: <span className="num">{fmtPct(record.valid_area_fraction)}</span>,
    },
    {
      key: 'ce',
      label: <Labeled text={es.stats.cellEquivalents} tip="cells" />,
      value: <span className="num">{region.full_cell_equivalents.toFixed(1)}</span>,
    },
  ];
  return (
    <div className={`statscard${compact ? ' compact' : ''}`}>
      <div className="stat-hero">
        <div className="stat-hero-label">
          <Labeled text={glossary.regionMean.plain} tip="regionMean" />
        </div>
        <div className="stat-hero-value">
          <ValueWithClass value={record.mean} legend={legend} />
        </div>
        {!compact && <div className="muted small">{es.stats.meanNote}</div>}
      </div>
      <dl className="stat-grid">
        {rows.map((r) => (
          <div key={r.key}>
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      {region.coarse && <CoarseWarning />}
      {record.mean === null && <Warning tone="info">{es.stats.noValidCells}</Warning>}
    </div>
  );
}
