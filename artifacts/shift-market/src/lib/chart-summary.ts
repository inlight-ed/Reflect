/**
 * The one-line text alternative of a chart (docs/analytics-ui.md, section 4): what a screen reader says
 * instead of the picture. Built only from the plotted points: span, last value, its change from the
 * point before, and the lowest and highest values with when they happened.
 */
export type SummaryPoint = { label: string; value: number | null | undefined };
export type SummaryFormat = { value: (value: number) => string; change: (pct: number) => string };

export type ChartSummaryParts = {
  from: string;
  to: string;
  last: string;
  change: string | null;
  min: string;
  minAt: string;
  max: string;
  maxAt: string;
};

/** Null when no point has a value: there is nothing to describe. */
export function chartSummaryParts(points: SummaryPoint[], format: SummaryFormat): ChartSummaryParts | null {
  const known = points.filter((point): point is { label: string; value: number } => typeof point.value === 'number' && Number.isFinite(point.value));
  if (!known.length) return null;
  const last = known.at(-1)!;
  const before = known.at(-2);
  const lowest = known.reduce((low, point) => (point.value < low.value ? point : low));
  const highest = known.reduce((high, point) => (point.value > high.value ? point : high));
  const change = before && before.value > 0 ? format.change(((last.value - before.value) / before.value) * 100) : null;
  return {
    from: known[0].label,
    to: last.label,
    last: format.value(last.value),
    change,
    min: format.value(lowest.value),
    minAt: lowest.label,
    max: format.value(highest.value),
    maxAt: highest.label,
  };
}
