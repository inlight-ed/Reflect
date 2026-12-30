import { cn } from '@/lib/utils';
import { useId, useState, type ReactNode } from 'react';
import { fill, formatDate, useI18n } from '@/lib/i18n';
import type { ChartSummaryParts } from '@/lib/chart-summary';
import { EmptyState } from '@/components/states';

/** A column of the chart's table view: the same points the picture shows, for the keyboard and screen readers. */
export type ChartColumn<Row> = { key: string; label: string; numeric?: boolean; render: (row: Row) => ReactNode };

/**
 * One wrapper for every chart (docs/analytics-ui.md, section 4): title, legend, "data as of", a body of
 * fixed height, and the states. No points shows the reason; one point shows the value, not a lone
 * dot. The body is an image with an accessible name and a one-line summary built from the data, and
 * a "Table" toggle shows the same points as a table.
 */
export function ChartCard<Row>({ title, legend, dataAsOf, summary, rows, columns, rowKey, single, empty, className = '', testId, headClassName = 'chart-head', bare = false, children }: {
  title: string;
  legend?: ReactNode;
  dataAsOf?: string;
  /** From chartSummaryParts; null when nothing has a value. */
  summary: ChartSummaryParts | null;
  rows: Row[];
  columns: ChartColumn<Row>[];
  rowKey: (row: Row) => string;
  /** Shown instead of the chart when there is a single point. */
  single?: ReactNode;
  /** The reason shown when there are no points. */
  empty?: string;
  className?: string;
  testId?: string;
  headClassName?: string;
  /** Inside a block that has its own card and heading: no card and no head; the title still names the chart. */
  bare?: boolean;
  children: ReactNode;
}) {
  const { locale, t } = useI18n();
  const [showTable, setShowTable] = useState(false);
  const summaryId = useId();
  const tableId = useId();
  const sentence = summary
    ? fill(t('chart.summary'), { title, from: summary.from, to: summary.to, last: summary.last, change: summary.change ? fill(t('chart.summary.change'), { change: summary.change }) : '', min: summary.min, minAt: summary.minAt, max: summary.max, maxAt: summary.maxAt })
    : '';
  return (
    <section className={cn(!bare && 'rf-card rf-card--pad', className) || undefined} data-testid={testId}>
      {!bare && <div className={headClassName}>
        <span className="card-title">{title}{dataAsOf && <span className="chart-asof" data-testid="chart-data-as-of">{fill(t('chart.dataAsOf'), { date: formatDate(dataAsOf, locale) })}</span>}</span>
        {legend && rows.length > 1 && <span className="chart-legend">{legend}</span>}
      </div>}
      {rows.length === 0
        ? <EmptyState label="chart" message={empty} />
        : rows.length === 1 && single
          ? <div className="chart-single" data-testid={testId ? `${testId}-single` : undefined}>{single}</div>
          : <>
            <div className="chart-body" role="img" aria-label={title} aria-describedby={sentence ? summaryId : undefined}>{children}</div>
            {sentence && <p id={summaryId} className="visually-hidden" data-testid={testId ? `${testId}-summary` : undefined}>{sentence}</p>}
          </>}
      {rows.length > 0 && <>
        <button type="button" className="chart-table-toggle" aria-expanded={showTable} aria-controls={tableId} onClick={() => setShowTable(!showTable)} data-testid={testId ? `${testId}-table-toggle` : undefined}>{t(showTable ? 'chart.table.hide' : 'chart.table.show')}</button>
        {showTable && <div className="table-wrap chart-table" id={tableId}>
          <table className="data-table">
            <caption className="visually-hidden">{title}</caption>
            <thead><tr>{columns.map((column) => <th key={column.key} className={column.numeric ? 'num' : undefined} scope="col">{column.label}</th>)}</tr></thead>
            <tbody>{rows.map((row) => <tr key={rowKey(row)}>{columns.map((column) => <td key={column.key} className={column.numeric ? 'num' : undefined}>{column.render(row)}</td>)}</tr>)}</tbody>
          </table>
        </div>}
      </>}
    </section>
  );
}
