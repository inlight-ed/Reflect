import type { Locale } from './i18n';

/**
 * One look for every chart: readable axis text, a tooltip that matches the cards, and short month
 * labels that fit on a phone. Colours come from the --rf-chart-* tokens in styles/tokens.css, read
 * once on first use; the fallbacks are the same values, for tests and the first paint.
 */
const fallback = {
  current: '#f2f4f7',
  previous: '#868d99',
  grid: '#1d1f24',
  axis: '#868d99',
  cursor: '#4a5563',
  surface: '#111215',
  border: '#2c2f36',
  text: '#e3e6eb',
  categorical: ['#6cc4ff', '#f0a6ca', '#a8e06c', '#c4b5fd', '#7fd6c4', '#f3d48c', '#fb9a5a', '#a7adb8'],
};
type Palette = typeof fallback;
let palette: Palette | undefined;

function readPalette(): Palette {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return fallback;
  const style = getComputedStyle(document.documentElement);
  const token = (name: string, value: string) => style.getPropertyValue(name).trim() || value;
  return {
    current: token('--rf-chart-current', fallback.current),
    previous: token('--rf-chart-previous', fallback.previous),
    grid: token('--rf-chart-grid', fallback.grid),
    axis: token('--rf-chart-axis', fallback.axis),
    cursor: token('--rf-chart-cursor', fallback.cursor),
    surface: token('--rf-color-surface-1', fallback.surface),
    border: token('--rf-color-border', fallback.border),
    text: token('--rf-color-text', fallback.text),
    categorical: fallback.categorical.map((value, index) => token(`--rf-chart-cat-${index + 1}`, value)),
  };
}

/** The palette, read from the tokens on first use (after the stylesheet has loaded). */
export function chartPalette(): Palette {
  // Before the stylesheet applies the tokens read empty, so the fallbacks are used and the read is retried later.
  if (!palette) {
    const read = readPalette();
    const loaded = typeof document === 'undefined' || typeof getComputedStyle !== 'function' || getComputedStyle(document.documentElement).getPropertyValue('--rf-chart-current').trim() !== '';
    if (loaded) palette = read;
    return read;
  }
  return palette;
}

/** The colours every chart uses; each is read from the palette when used. */
export const chartColors = {
  get accent() { return chartPalette().current; },
  get previous() { return chartPalette().previous; },
  get grid() { return chartPalette().grid; },
  get axis() { return chartPalette().axis; },
  get surface() { return chartPalette().surface; },
  get border() { return chartPalette().border; },
  get text() { return chartPalette().text; },
};

/**
 * A colour per series that stays with the series (C01-13): each key hashes into the categorical
 * palette, and a collision takes the next free colour. Keys are placed in sorted order, so the colour
 * of a distributor does not change when the report lists its partners in another order.
 */
export function seriesColors(keys: string[]): Record<string, string> {
  const colors = chartPalette().categorical;
  const taken = new Set<number>();
  const result: Record<string, string> = {};
  for (const key of [...new Set(keys)].sort()) {
    let hash = 0;
    for (const char of key) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
    let index = hash % colors.length;
    // With more series than colours, colours repeat; until then each series has its own.
    for (let step = 0; step < colors.length && taken.has(index); step += 1) index = (index + 1) % colors.length;
    taken.add(index);
    result[key] = colors[index];
  }
  return result;
}

export const axisTick = { get fill() { return chartColors.axis; }, fontSize: 11 };

export const gridProps = { get stroke() { return chartColors.grid; }, strokeDasharray: '3 6', vertical: false } as const;

export const tooltipProps = {
  separator: ': ',
  get cursor() { return { stroke: chartPalette().cursor, strokeWidth: 1 }; },
  get contentStyle() { return { background: chartColors.surface, border: `1px solid ${chartColors.border}`, borderRadius: 6, color: chartColors.text, fontSize: 12, padding: '8px 10px', boxShadow: '0 8px 24px rgba(0,0,0,0.35)' }; },
  get labelStyle() { return { color: chartColors.text, fontWeight: 600, marginBottom: 4 }; },
  itemStyle: { padding: 0 },
} as const;

const shortMonths: Record<Exclude<Locale, 'en'>, string[]> = {
  ru: ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
  kk: ['қаң', 'ақп', 'нау', 'сәу', 'мам', 'мау', 'шіл', 'там', 'қыр', 'қаз', 'қар', 'жел'],
};

/** "июн 26" / "мау 26" / "Jun 26": axis labels that stay short on narrow screens. */
export function formatMonthShort(value: string, locale: Locale) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.valueOf())) return value;
  const year = String(date.getUTCFullYear()).slice(2);
  if (locale === 'en') return `${new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(date)} ${year}`;
  return `${shortMonths[locale][date.getUTCMonth()]} ${year}`;
}

/** Percentage change between the last two points, or null when there is nothing to compare. */
export function lastChange(values: number[]) {
  if (values.length < 2) return null;
  const previous = values.at(-2) ?? 0;
  const latest = values.at(-1) ?? 0;
  return previous > 0 ? ((latest - previous) / previous) * 100 : null;
}
