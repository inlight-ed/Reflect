import { formatNumber, type Locale } from './i18n';

/**
 * Display formats for analytics (docs/analytics-ui.md, 2.1). Every percent, change and multiplier on
 * screen goes through here, so the sign, the minus and the decimals are the same everywhere.
 * Money, counts and dates stay in i18n.ts.
 */

/** The real minus sign (U+2212): the same width as "+", unlike the hyphen. */
export const MINUS = '−';

const withMinus = (text: string) => text.replace(/^-/, MINUS);

/** A value that is already in percent: 12.5 → "12,5%". */
export function formatPercentValue(value: number, locale: Locale, maximumFractionDigits = 1) {
  return `${withMinus(formatNumber(value, locale, maximumFractionDigits))}%`;
}

/** A part of a whole given as a fraction: 0.125 → "12,5%". */
export function formatShare(fraction: number, locale: Locale, maximumFractionDigits = 1) {
  return formatPercentValue(fraction * 100, locale, maximumFractionDigits);
}

/** Sign for a change, after rounding to what is shown: a change that shows as zero has none. */
function signOf(value: number, maximumFractionDigits: number) {
  const shown = Number(Math.abs(value).toFixed(maximumFractionDigits));
  if (shown === 0) return '';
  return value > 0 ? '+' : MINUS;
}

/** A change in percent: 12.5 → "+12,5%", −3 → "−3%", 0.04 → "0%". */
export function formatChange(pct: number, locale: Locale, maximumFractionDigits = 1) {
  return `${signOf(pct, maximumFractionDigits)}${formatNumber(Math.abs(pct), locale, maximumFractionDigits)}%`;
}

const pointsUnit: Record<Locale, string> = { ru: 'п.п.', kk: 'п.т.', en: 'pp' };

/** A change of a percentage, in percentage points: 1.2 → "+1,2 п.п.". */
export function formatPoints(pp: number, locale: Locale, maximumFractionDigits = 1) {
  return `${signOf(pp, maximumFractionDigits)}${formatNumber(Math.abs(pp), locale, maximumFractionDigits)}\u00a0${pointsUnit[locale]}`;
}

/** A ratio such as ROAS: 3.4 → "3,4x". */
export function formatMultiplier(value: number, locale: Locale, maximumFractionDigits = 2) {
  return `${withMinus(formatNumber(value, locale, maximumFractionDigits))}x`;
}
