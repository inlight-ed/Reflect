import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { seriesColors } from '../lib/chart-theme';
import { __lookup, fill, formatMonthYear, type Locale } from '../lib/i18n';
import { demoSalesReport, rowsToReport } from '../lib/sales-report';

const locales: Locale[] = ['ru', 'kk', 'en'];

describe('partner report', () => {
  it('names no real company in the demo and has the neutral names in every language', () => {
    const labels = demoSalesReport.series.map((series) => series.label);
    assert.deepEqual(labels, ['Сеть 1', 'Сеть 2', 'Сеть 3', 'Сеть 4']);
    for (const locale of locales) assert.equal(new Set(labels.map((label) => __lookup(locale, label))).size, 4, locale);
    assert.equal(__lookup('kk', 'Сеть 1'), '1-желі');
    assert.equal(__lookup('en', 'Сеть 1'), 'Chain 1');
    assert.equal(new Set(Object.values(seriesColors(labels))).size, 4, 'each has its own colour');
  });

  it('still recognises real partners in an uploaded file', () => {
    const { series } = rowsToReport([{ Период: '2026-07-01', Дистрибьютор: 'магнум', Заказы: 20 }, { Период: '2026-07-01', Дистрибьютор: 'France House', Заказы: 10 }]);
    assert.deepEqual(series.map((item) => item.label), ['Magnum', 'Французский дом']);
  });

  it('writes the report months without a doubled full stop', () => {
    for (const locale of locales) {
      for (let month = 1; month <= 12; month += 1) {
        const day = `2026-${String(month).padStart(2, '0')}-01`;
        const text = fill(__lookup(locale, 'sales.scope')!, { from: formatMonthYear(day, locale), to: formatMonthYear(day, locale) });
        assert.doesNotMatch(text, /\.\s*\./, text);
      }
    }
  });
});

describe('quiet text', () => {
  const css = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };

  it('.reveal-meta takes a text token that reads at 4.5:1 or more on cards', () => {
    const token = css('index.css').match(/\.reveal-meta \{[^}]*color:var\((--rf-color-text-[a-z]+)\)/)?.[1];
    assert.ok(token, 'the colour comes from a token');
    const value = (name: string) => css('styles/tokens.css').match(new RegExp(`${name}: (#[0-9a-f]{6})`))![1]!;
    for (const surface of ['--rf-color-surface-1', '--rf-color-surface-raised']) {
      const ratio = (luminance(value(token)) + 0.05) / (luminance(value(surface)) + 0.05);
      assert.ok(ratio >= 4.5, `${token} on ${surface}: ${ratio.toFixed(2)}`);
    }
  });
});
