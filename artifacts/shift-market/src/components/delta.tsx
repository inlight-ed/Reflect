import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { formatChange } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { MissingValue, type MissingReason } from '@/components/states';

export type ChangeTone = 'positive' | 'negative' | 'neutral';

/**
 * One tone rule for every change on screen (docs/analytics-ui.md, 2.2; C01-12):
 * - no value (no previous period, a zero base, months that cannot be compared) is neutral;
 * - a change that shows as zero after rounding is neutral;
 * - otherwise `good` decides when the API gives a verdict (spend going down is good), else the sign.
 */
export function changeTone(pct: number | null | undefined, good?: boolean, maximumFractionDigits = 1): ChangeTone {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return 'neutral';
  if (Number(Math.abs(pct).toFixed(maximumFractionDigits)) === 0) return 'neutral';
  return (good ?? pct > 0) ? 'positive' : 'negative';
}

/** Percent change between two values, or null when there is no base to compare with (missing or zero). */
export function percentChange(latest: number | null | undefined, previous: number | null | undefined): number | null {
  if (latest === null || latest === undefined || previous === null || previous === undefined) return null;
  if (!Number.isFinite(latest) || !Number.isFinite(previous) || previous <= 0) return null;
  return ((latest - previous) / previous) * 100;
}

/**
 * A change in percent with its sign and tone; the arrow, when shown, follows the sign, so colour is
 * never the only cue. A missing change is "—" with its reason, never 0.
 */
export function Delta({ pct, good, arrow = false, maximumFractionDigits = 1, missing = 'notCalculable', className = '', testId }: {
  pct: number | null | undefined;
  good?: boolean;
  arrow?: boolean;
  maximumFractionDigits?: number;
  missing?: MissingReason;
  className?: string;
  testId?: string;
}) {
  const { locale } = useI18n();
  const tone = changeTone(pct, good, maximumFractionDigits);
  const classes = ['delta', tone, className].filter(Boolean).join(' ');
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return <span className={classes} data-tone={tone} data-testid={testId}><MissingValue reason={missing} /></span>;
  }
  const Arrow = pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={classes} data-tone={tone} data-testid={testId}>
      {arrow && tone !== 'neutral' ? <Arrow size={12} aria-hidden /> : null}
      {formatChange(pct, locale, maximumFractionDigits)}
    </span>
  );
}
