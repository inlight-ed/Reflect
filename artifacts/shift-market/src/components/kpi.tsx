import type { ReactNode } from 'react';
import { useI18n } from '@/lib/i18n';
import { MissingValue, type MissingReason } from '@/components/states';

/**
 * One KPI block for every number tile in the app (docs/analytics-ui.md, section 3): label, value, change
 * with its comparison, optional note. A value that is not there is "—" with its reason, never 0.
 * The old class names (metric-card, metric-value, metric-change) stay, so tiles look as before.
 */
export type KpiTileProps = {
  /** Already translated; may carry a glossary Hint. */
  label: ReactNode;
  /** Already formatted; null or undefined shows MissingValue. */
  value: ReactNode | null | undefined;
  missing?: MissingReason;
  /** Usually a <Delta>, or a line naming the comparison. */
  change?: ReactNode;
  /** Tone of the change line when it is not a <Delta> carrying its own (MetricCards' API verdict). */
  changeTone?: 'positive' | 'negative' | 'neutral';
  changeTestId?: string;
  note?: ReactNode;
  /** The value is an estimate (dashed badge, as before). */
  estimated?: boolean;
  /** Some inputs are missing: a "partially" badge, with what is missing in its tooltip. */
  partial?: string;
  /** Colour of the value itself, only where it carries a meaning (a loss, undercutting sellers). */
  valueTone?: 'negative' | 'positive';
  size?: 'md' | 'sm';
  className?: string;
  testId?: string;
  valueTestId?: string;
  /** A tile that filters the page below is a button; `active` marks the filter in use. */
  onClick?: () => void;
  active?: boolean;
  title?: string;
};

export function KpiTile({ label, value, missing = 'notProvided', change, changeTone, changeTestId, note, estimated, partial, valueTone, size = 'md', className = '', testId, valueTestId, onClick, active, title }: KpiTileProps) {
  const { t } = useI18n();
  const classes = ['rf-card', 'metric-card', 'kpi-tile', size === 'sm' ? 'kpi-tile--sm' : '', onClick ? 'kpi-tile--button' : '', active ? 'active' : '', className].filter(Boolean).join(' ');
  const body = <>
    <div className="eyebrow">{label}</div>
    <div className={`metric-value ${valueTone ?? ''}`} data-testid={valueTestId}>
      {value === null || value === undefined ? <MissingValue reason={missing} /> : value}
      {estimated && <span className="metric-estimate" title={t('metric.estimated.hint')} data-testid={testId ? `${testId}-estimated` : undefined}>{t('metric.estimated')}</span>}
      {partial && <span className="metric-estimate kpi-partial" title={partial} data-testid={testId ? `${testId}-partial` : undefined}>{t('metric.partial')}</span>}
    </div>
    {change !== undefined && change !== null && <div className={['metric-change', changeTone].filter(Boolean).join(' ')} data-testid={changeTestId}>{change}</div>}
    {note && <div className="kpi-note">{note}</div>}
  </>;
  return onClick
    ? <button type="button" className={classes} onClick={onClick} aria-pressed={active} title={title} data-testid={testId}>{body}</button>
    : <div className={classes} title={title} data-testid={testId}>{body}</div>;
}

/** The grid tiles sit in: four across by default, fewer on narrow screens (the grid-N rules). */
export function KpiGrid({ children, columns = 4, className = '', label, testId }: { children: ReactNode; columns?: 3 | 4 | 5; className?: string; label?: string; testId?: string }) {
  return <div className={`grid grid-${columns} kpi-grid ${className}`.trim()} role={label ? 'group' : undefined} aria-label={label} data-testid={testId}>{children}</div>;
}
