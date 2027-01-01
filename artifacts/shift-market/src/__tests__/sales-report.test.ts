import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { seriesColors } from '../lib/chart-theme';
import { __lookup, fill, formatMonthYear, type Locale } from '../lib/i18n';
import { OTHER_SERIES, parseSalesReport, readOldReport, reportTotals, reportView, rowsToReport, TOTAL_SERIES } from '../lib/sales-report';

const locales: Locale[] = ['ru', 'kk', 'en'];

describe('partner report', () => {
  it('has the neutral names of the demo chains in every language', () => {
    const labels = ['Сеть 1', 'Сеть 2', 'Сеть 3', 'Сеть 4'];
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

describe('rows of the partner report', () => {
  const rows = (list: Array<Record<string, unknown>>) => rowsToReport(list).rows.map((row) => [row.day, row.partner, row.orders]);

  it('adds up a day and partner, keeps a written zero and leaves an empty cell out', () => {
    assert.deepEqual(rows([{ Дата: '2026-07-01', Партнёр: 'Sulpak', Заказы: 2 }, { Дата: '01.07.2026', Партнёр: 'sulpak ', Заказы: 3 }]), [['2026-07-01', 'Sulpak', 5]]);
    assert.deepEqual(rows([{ Дата: '2026-07-01', Magnum: 0, Sulpak: 4 }, { Дата: '2026-07-02', Magnum: '', Sulpak: 5 }, { Дата: '2026-07-03', Magnum: 7, Sulpak: 5 }]),
      [['2026-07-01', 'Magnum', 0], ['2026-07-01', 'Sulpak', 4], ['2026-07-02', 'Sulpak', 5], ['2026-07-03', 'Magnum', 7], ['2026-07-03', 'Sulpak', 5]]);
  });

  it('counts no total twice and takes no money for orders', () => {
    assert.deepEqual(rows([{ Дата: '2026-07-01', Magnum: 3, Sulpak: 4, Итого: 7 }]), [['2026-07-01', 'Magnum', 3], ['2026-07-01', 'Sulpak', 4]]);
    assert.deepEqual(rows([{ Дата: '2026-07-01', Дистрибьютор: 'Magnum', Заказы: 3 }, { Дата: '2026-07-01', Дистрибьютор: 'Итого', Заказы: 3 }]), [['2026-07-01', 'Magnum', 3]]);
    assert.deepEqual(rows([{ Дата: '2026-07-01', Заказы: 3, 'Выручка, ₸': 45000 }]), [['2026-07-01', TOTAL_SERIES, 3]]);
    assert.deepEqual(rows([{ Дата: '2026-07-01', Выручка: 45000 }]), []);
  });

  it('reads month names in Russian and Kazakh and skips a line without a date', () => {
    const report = rowsToReport([{ Месяц: 'Июль 2026', Заказы: 3 }, { Месяц: 'тамыз 2026 ж.', Заказы: 4 }, { Месяц: 'сентябрь 2026 г.', Заказы: 5 }, { Месяц: 'Итого', Заказы: 12 }, { Месяц: 'Week 32', Заказы: 1 }]);
    assert.deepEqual(report.rows.map((row) => row.day), ['2026-07-01', '2026-08-01', '2026-09-01']);
    assert.equal(report.skipped, 2);
  });

  it('says when no period is a date or there are too many rows', async () => {
    await assert.rejects(parseSalesReport(new File(['период,заказы\nнеделя 1,5\n'], 'weeks.csv')), /sales\.error\.dates/);
    const lines = Array.from({ length: 10_001 }, (_, index) => `2026-07-01,P${index},1`).join('\n');
    await assert.rejects(parseSalesReport(new File([`дата,партнер,заказы\n${lines}\n`], 'big.csv')), /sales\.error\.tooManyRows/);
  });

  it('groups the smallest of many partners for the charts, not in the stored rows', () => {
    const many = rowsToReport(Array.from({ length: 10 }, (_, index) => ({ Дата: '2026-07-01', Партнёр: `P${index}`, Заказы: index + 1 })));
    assert.equal(many.rows.length, 10);
    assert.equal(many.series.length, 8);
    assert.equal(many.series.at(-1)?.label, OTHER_SERIES);
    assert.equal(many.points[0]!.total, 55);
  });

  it('leaves a partner without a row out of the point, so it does not look like a fall to zero', () => {
    const { points, series } = rowsToReport([{ Дата: '2026-07-01', Magnum: 3, Sulpak: 4 }, { Дата: '2026-07-02', Magnum: 3, Sulpak: '' }, { Дата: '2026-07-03', Magnum: 3, Sulpak: 0 }]);
    const sulpak = series.find((item) => item.label === 'Sulpak')!.key;
    assert.deepEqual(points.map((point) => point[sulpak]), [4, undefined, 0]);
  });

  it('turns a report the earlier version kept in the browser into rows', () => {
    const old = { fileName: 'old.csv', uploadedAt: '2026-08-01T00:00:00.000Z', rowsProcessed: 3, series: [{ key: 's0', label: 'Magnum' }, { key: 's1', label: 'Sulpak' }], points: [{ period: '2026-06-01', sortKey: 1, total: 5, s0: 5, s1: 0 }, { period: 'июль 2026', sortKey: 2, total: 9, s0: 4, s1: 5 }] };
    const read = readOldReport(JSON.stringify(old))!;
    assert.deepEqual(read.rows, [{ day: '2026-06-01', partner: 'Magnum', orders: 5 }, { day: '2026-07-01', partner: 'Magnum', orders: 4 }, { day: '2026-07-01', partner: 'Sulpak', orders: 5 }]);
    assert.deepEqual(reportView(read).points.map((point) => point.total), [5, 9]);
    assert.equal(readOldReport('{"points":1}'), null);
    assert.equal(readOldReport('not json'), null);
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

describe('reportTotals', () => {
  const day = (index: number) => new Date(Date.UTC(2026, 5, 1 + index)).toISOString().slice(0, 10);
  const report = (rows: Array<[number, string, number]>, uploadedAt = '2026-12-01T00:00:00.000Z') => reportView({ fileName: 'f.csv', rowsProcessed: rows.length, uploadedAt, rows: rows.map(([index, partner, orders]) => ({ day: day(index), partner, orders })) });
  const daily = (count: number, partner: string, orders: (index: number) => number): Array<[number, string, number]> => Array.from({ length: count }, (_, index) => [index, partner, orders(index)]);

  it('adds up the last 30 days of a daily report and compares them with the 30 before', () => {
    const totals = reportTotals(report([...daily(60, 'A', (index) => (index < 30 ? 10 : 12)), ...daily(60, 'B', () => 5)]))!;
    assert.deepEqual([totals.days, totals.orders, totals.previous, totals.from, totals.to], [30, 510, 450, day(30), day(59)]);
    assert.deepEqual(totals.series, { s0: { orders: 360, previous: 300 }, s1: { orders: 150, previous: 150 } });
  });

  it('gives no comparison when a partner has a gap or the file is too short for two windows', () => {
    const gap = reportTotals(report([...daily(60, 'A', () => 10), ...daily(60, 'B', () => 5).filter(([index]) => index !== 40)]))!;
    assert.deepEqual([gap.orders, gap.previous, gap.series.s0!.previous, gap.series.s1!.previous], [445, undefined, 300, undefined]);
    assert.deepEqual([reportTotals(report(daily(45, 'A', () => 10)))!.orders, reportTotals(report(daily(45, 'A', () => 10)))!.previous], [300, undefined]);
  });

  it('leaves out the day of the upload: it is not whole yet', () => {
    const totals = reportTotals(report(daily(61, 'A', (index) => (index === 60 ? 1 : 10)), `${day(60)}T08:00:00.000Z`))!;
    assert.deepEqual([totals.to, totals.orders, totals.previous], [day(59), 300, 300]);
  });

  it('shows the last period of a monthly report and of a daily one shorter than the window', () => {
    const monthly = reportTotals(report([[0, 'A', 100], [30, 'A', 120]]))!;
    assert.deepEqual([monthly.days, monthly.orders, monthly.previous], [null, 120, 100]);
    assert.deepEqual([reportTotals(report(daily(10, 'A', () => 7)))!.days, reportTotals(report(daily(10, 'A', () => 7)))!.orders], [null, 7]);
  });
});
