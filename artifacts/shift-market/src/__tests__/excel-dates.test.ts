import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import * as XLSX from 'xlsx';
import { parseFile, parseMatrices } from '../lib/import-parse';
import { buildRows, detect } from '../lib/importer';
import { parseMediaPlan } from '../lib/media-plan';
import { parseSalesReport, rowsToReport } from '../lib/sales-report';

const DAY_FORMAT = 'dd.mm.yyyy';
const TIME_FORMAT = 'dd.mm.yyyy hh:mm';
/** Excel keeps a date as a day count without a time zone: 46204 is 1 July 2026. */
const JULY_1 = 46_204;
const AUGUST_1 = 46_235;
const date = (serial: number, z = DAY_FORMAT): XLSX.CellObject => ({ t: 'n', v: serial, z });

function workbook(rows: unknown[][], { bookType = 'xlsx' as 'xlsx' | 'xls', isoCells = false, name = 'Лист1' } = {}) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return new File([XLSX.write(book, { type: 'array', bookType, cellDates: isoCells }) as ArrayBuffer], `file.${bookType}`);
}

const original = process.env['TZ'];
for (const [zone, offset] of [['Asia/Almaty', -300], ['UTC', 0], ['America/New_York', 240]] as const) {
  describe(`dates in spreadsheet cells, browser in ${zone}`, () => {
    before(() => {
      process.env['TZ'] = zone;
      assert.equal(new Date(2026, 7, 1).getTimezoneOffset(), offset, 'the time zone of the test did not change');
    });
    after(() => { if (original === undefined) delete process.env['TZ']; else process.env['TZ'] = original; });

    for (const bookType of ['xlsx', 'xls'] as const) {
      it(`keeps the day of ad spend and the time of orders (${bookType})`, async () => {
        const [ads] = await parseFile(workbook([['Дата', 'Канал', 'Расход'], [date(AUGUST_1), 'Kaspi', 100], [date(AUGUST_1 + 1), 'Kaspi', 200]], { bookType, name: 'Реклама' }));
        assert.deepEqual(buildRows(detect(ads!.sheet, ads!.rows)).ads?.map((row) => row.day), ['2026-08-01', '2026-08-02']);

        const orders = [['№ заказа', 'Дата', 'Артикул', 'Количество', 'Сумма'], ['1', date(AUGUST_1), 'A', 1, 100], ['2', date(AUGUST_1 + 10 / 24, TIME_FORMAT), 'A', 1, 100], ['3', date(AUGUST_1 + 1.5 / 24, TIME_FORMAT), 'A', 1, 100]];
        const [sheet] = await parseFile(workbook(orders, { bookType, name: 'Продажи' }));
        assert.deepEqual(buildRows(detect(sheet!.sheet, sheet!.rows)).orders?.map((row) => row.orderedAt), ['2026-08-01', '2026-08-01 10:00', '2026-08-01 01:30']);
      });
    }

    it('reads dates written as ISO text cells the same way', async () => {
      const [ads] = await parseFile(workbook([['Дата', 'Канал', 'Расход'], [date(AUGUST_1), 'Kaspi', 100]], { isoCells: true, name: 'Реклама' }));
      assert.equal(buildRows(detect(ads!.sheet, ads!.rows)).ads?.[0]?.day, '2026-08-01');
    });

    it("shows July and August as July and August in the partners' report", async () => {
      const report = await parseSalesReport(workbook([['Месяц', 'Magnum', 'Sulpak'], [date(JULY_1), 10, 20], [date(AUGUST_1), 30, 40]]));
      assert.deepEqual(report.points.map((point) => point.period), ['2026-07-01', '2026-08-01']);
      assert.ok(report.points[0]!.sortKey < report.points[1]!.sortKey);
    });

    it('reads dates typed as text on their own day', () => {
      const days = rowsToReport(['2026-08-01', '02.08.2026', '2026-08-03 01:00', '04.08.2026 23:30', '5 August 2026', '2026-09', '2027'].map((Дата) => ({ Дата, Заказы: 1 })));
      assert.deepEqual(days.points.map((point) => point.period), ['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04', '2026-08-05', '2026-09-01', '2027-01-01']);
    });

    it('keeps the day in a media plan and in plain grids', async () => {
      const rows = [['План'], ['Площадка', 'Формат', 'Период', 'Стоимость'], ['Wolt', 'Баннер', date(AUGUST_1), 100_000]];
      const matrices = await parseMatrices(workbook(rows));
      assert.equal(matrices[0]!.matrix[2]![2], '2026-08-01');
      assert.equal(parseMediaPlan(matrices)?.placements[0]?.period, '2026-08-01');
    });
  });
}
