
/**
 * Reads a brand's orders report (CSV/XLSX) in the browser into rows of day, partner and orders. A signed-in
 * brand's rows are stored on the server for its workspace; the demo keeps its file in the tab.
 *
 * Two layouts are recognised:
 *  - long:  one row per period × partner, with a partner column and an orders column;
 *  - wide:  one row per period, with one numeric column per partner (or a single orders column).
 * Partner names come from the file itself, so any distributor, store or channel works.
 */

import type { PartnerReport, PartnerReportRow } from "@workspace/api-client-react";
import { cellValue, readWorkbook } from "./import-parse";

export const TOTAL_SERIES = "__total__";
export const OTHER_SERIES = "__other__";
export const MAX_SERIES = 8;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** The API takes no more rows and no longer names (openapi.yaml, PartnerReportInput). */
export const MAX_REPORT_ROWS = 10_000;
const MAX_NAME = 120;
const MAX_FILE_NAME = 200;

export type SalesSeries = { key: string; label: string };

export type SalesPoint = {
  period: string;
  sortKey: number;
  total: number;
  /** Undefined where the report has no row for the partner: not known, which is not zero. */
  [seriesKey: string]: number | string | undefined;
};

export type SalesReportView = PartnerReport & { series: SalesSeries[]; points: SalesPoint[] };
/** `skipped`: lines left out because their period is not a date, such as a closing "Total". */
export type ImportedSalesReport = SalesReportView & { skipped: number };

type Row = Record<string, unknown>;

const periodAliases = ["period", "date", "month", "week", "day", "дата", "период", "месяц", "неделя", "день", "күн", "ай", "кезең"];
const partnerAliases = ["distributor", "retailer", "store", "partner", "channel", "seller", "дистрибьютор", "ритейлер", "магазин", "партнер", "канал", "продавец", "дистрибьютер", "серіктес", "дүкен", "арна"];
const orderAliases = ["orders", "order", "orderqty", "quantity", "qty", "sales", "заказы", "заказ", "количество", "продажи", "тапсырыстар", "сату", "саны"];

// Spelling variants of partners this brand already works with; unknown names are kept as written.
const knownPartners: Record<string, string[]> = {
  MonAmie: ["monamie", "мон ами", "монами"],
  Magnum: ["magnum", "магнум"],
  Cosmart: ["cosmart", "космарт"],
  "Французский дом": ["французский дом", "france house", "french house"],
};

function normalize(value: unknown) {
  return String(value ?? "")
    .toLocaleLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-яәіңғүұқөһ0-9]+/gi, "");
}

function findKey(row: Row, aliases: string[]) {
  return Object.keys(row).find((key) => aliases.includes(normalize(key)));
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  const text = String(value ?? "").replace(/[\s\u00a0]/g, "").replace(/[₸$€]/g, "");
  if (!text) return undefined;
  const parsed = Number(text.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function partnerLabel(value: unknown): string | undefined {
  const raw = String(value ?? "").trim();
  if (!raw) return undefined;
  const normalized = normalize(raw);
  const known = Object.entries(knownPartners).find(([, aliases]) => aliases.some((alias) => normalize(alias) === normalized));
  return known ? known[0] : raw;
}

/** Totals next to the partners would count every order twice; money is not a number of orders. */
const totalNames = /^(итого|всего|total|grandtotal|барлығы|жиыны)$/;
const moneyNames = /^(выручка|сумма|оборот|стоимость|цена|revenue|amount|gmv|price|түсім|сома|баға)(продаж|заказов|вт|в|тг|тенге|kzt)*$/;

const monthStems = ["янв|қаң", "фев|ақп", "мар|нау", "апр|сәу", "ма[йя]|мам", "июн|мау", "июл|шіл", "авг|там", "сен|қыр", "окт|қаз", "ноя|қар", "дек|жел"].map((stems) => new RegExp(`^(?:${stems})`));

/** The calendar day a text names, whatever the browser's time zone. */
function calendarDay(text: string): number | undefined {
  const parts = text.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:[ T].*)?)?)?$/)?.slice(1)
    ?? text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?: [\d:]+)?$/)?.slice(1).reverse();
  if (parts) {
    const [year, month, day] = parts.map((part) => Number(part ?? 1)) as [number, number, number];
    const time = Date.UTC(year, month - 1, day);
    // 31.02 would roll over to 3 March: not a date.
    return new Date(time).getUTCMonth() === month - 1 && new Date(time).getUTCDate() === day ? time : undefined;
  }
  // "Июль 2026", "июль 2026 г.", "шілде 2026": the browser knows only English month names.
  const named = text.toLocaleLowerCase().match(/^([а-яёәіңғүұқөһ]+)\.?\s+(\d{4})(?:\s*[гж]\.?)?$/);
  const month = named ? monthStems.findIndex((stem) => stem.test(named[1]!)) : -1;
  if (named && month >= 0) return Date.UTC(Number(named[2]), month, 1);
  // Without a year ("Week 32") the browser would make one up.
  if (!/\d{4}/.test(text)) return undefined;
  // Anything else ("5 August 2026") is read by the browser in local time, so its local day is the one written.
  const parsed = new Date(text);
  return text && !Number.isNaN(parsed.valueOf()) ? Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()) : undefined;
}

/** Orders by day and partner, as the file gives them, and the lines whose period is not a date. */
function toPartnerRows(rows: Row[]): { rows: PartnerReportRow[]; skipped: number } {
  const byKey = new Map<string, PartnerReportRow>();
  let skipped = 0;
  // The same partner spelled differently ("Sulpak" / "sulpak ") is one series, labelled as first seen.
  const canonical = new Map<string, string>();
  const unify = (label: string) => {
    const key = normalize(label) || label;
    if (!canonical.has(key)) canonical.set(key, label.slice(0, MAX_NAME));
    return canonical.get(key)!;
  };
  const sample = rows[0] ?? {};
  const periodKey = findKey(sample, periodAliases);
  if (!periodKey) return { rows: [], skipped };
  const partnerKey = findKey(sample, partnerAliases);
  const ordersKey = findKey(sample, orderAliases);
  const isTotal = (value: unknown) => totalNames.test(normalize(value));

  // Wide layout: every other column that is mostly numeric is a partner (or the single orders column).
  const numeric = partnerKey
    ? []
    : Object.keys(sample).filter((key) => key !== periodKey && !moneyNames.test(normalize(key)) && rows.slice(0, 50).filter((row) => asNumber(row[key]) !== undefined).length >= Math.min(rows.length, 50) * 0.6);
  const partnerColumns = numeric.filter((key) => !isTotal(key));
  const wideColumns = partnerColumns.length ? partnerColumns : numeric;
  const onlyTotals = partnerKey ? rows.every((row) => !partnerLabel(row[partnerKey]) || isTotal(row[partnerKey])) : false;

  for (const row of rows) {
    const text = String(row[periodKey] ?? "").trim();
    const time = calendarDay(text);
    if (time === undefined) {
      if (text) skipped += 1;
      continue;
    }
    const day = new Date(time).toISOString().slice(0, 10);
    // A zero written in the file is kept: it says there were no orders, an empty cell says nothing.
    const add = (partner: string, amount: number | undefined) => {
      if (amount === undefined || amount < 0) return;
      const key = `${day}|${partner}`;
      byKey.set(key, { day, partner, orders: (byKey.get(key)?.orders ?? 0) + amount });
    };

    if (partnerKey && ordersKey) {
      const label = partnerLabel(row[partnerKey]);
      if (label && isTotal(label)) { if (onlyTotals) add(TOTAL_SERIES, asNumber(row[ordersKey])); }
      else if (label) add(unify(label), asNumber(row[ordersKey]));
    } else if (wideColumns.length === 1) {
      add(TOTAL_SERIES, asNumber(row[wideColumns[0]]));
    } else {
      for (const column of wideColumns) add(unify(partnerLabel(column) ?? column), asNumber(row[column]));
    }
  }
  return { rows: [...byKey.values()], skipped };
}

/** What the charts draw: one point per period, the largest partners as series and the rest together. */
export function reportView(report: PartnerReport): SalesReportView {
  const periods = new Map<string, Map<string, number>>();
  const volume = new Map<string, number>();
  for (const { day, partner, orders } of report.rows) {
    const values = periods.get(day) ?? new Map<string, number>();
    periods.set(day, values.set(partner, (values.get(partner) ?? 0) + orders));
    volume.set(partner, (volume.get(partner) ?? 0) + orders);
  }
  const ranked = [...volume.entries()].filter(([, orders]) => orders > 0).sort((a, b) => b[1] - a[1]).map(([label]) => label);
  const kept = ranked.length > MAX_SERIES ? ranked.slice(0, MAX_SERIES - 1) : ranked;
  const hasOther = ranked.length > kept.length;
  const series: SalesSeries[] = [...kept, ...(hasOther ? [OTHER_SERIES] : [])].map((label, index) => ({ key: `s${index}`, label }));
  const keyOf = new Map(series.map((item) => [item.label, item.key]));
  const otherKey = keyOf.get(OTHER_SERIES);

  const points = [...periods.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, values]) => {
    const point: SalesPoint = { period, sortKey: Date.parse(period), total: 0 };
    for (const [label, amount] of values) {
      const key = keyOf.get(label) ?? otherKey;
      if (!key) continue;
      point[key] = Number(point[key] ?? 0) + amount;
      point.total += amount;
    }
    return point;
  }).filter((point) => point.total > 0);
  return { ...report, series, points };
}

export function rowsToReport(rows: Row[], fileName = ""): ImportedSalesReport {
  const { rows: partnerRows, skipped } = toPartnerRows(rows);
  return { ...reportView({ fileName: fileName.slice(0, MAX_FILE_NAME), uploadedAt: new Date().toISOString(), rowsProcessed: rows.length, rows: partnerRows }), skipped };
}

function csvRows(text: string) {
  const head = text.split("\n").slice(0, 3).join("\n");
  const delimiter = head.split(";").length > head.split(",").length ? ";" : head.includes("\t") ? "\t" : ",";
  const lines = text.replace(/^\ufeff/, "").split(/\r?\n/).filter((line) => line.trim());
  const parseLine = (line: string) => {
    const cells: string[] = [];
    let current = "";
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (char === '"') {
        if (quoted && line[index + 1] === '"') { current += '"'; index += 1; }
        else quoted = !quoted;
      } else if (char === delimiter && !quoted) {
        cells.push(current.trim()); current = "";
      } else current += char;
    }
    cells.push(current.trim());
    return cells;
  };
  const headers = parseLine(lines[0] ?? "");
  return lines.slice(1).map((line) => {
    const cells = parseLine(line);
    return Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""]));
  });
}

export async function parseSalesReport(file: File): Promise<ImportedSalesReport> {
  if (file.size > MAX_FILE_BYTES) throw new Error("Файл слишком большой. Максимум 10 МБ.");
  const extension = file.name.split(".").pop()?.toLowerCase();
  let rows: Row[];

  if (extension === "csv") rows = csvRows(await file.text());
  else if (extension === "xlsx" || extension === "xls") {
    // Loaded only when someone uploads a spreadsheet: the library is large.
    const { XLSX, workbook } = await readWorkbook(file);
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) throw new Error("В файле нет листа с данными.");
    rows = XLSX.utils.sheet_to_json<Row>(workbook.Sheets[firstSheet], { defval: "", UTC: true })
      .map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, cellValue(value)])));
  } else throw new Error("Поддерживаются только файлы CSV, XLSX и XLS.");

  const report = rowsToReport(rows, file.name);
  if (!report.points.length) {
    throw new Error(report.skipped && !report.rows.length
      ? "sales.error.dates"
      : "Не удалось найти строки с периодом и количеством заказов. Добавьте колонки «Дата/Период», «Заказы» и «Дистрибьютор» или отдельные колонки дистрибьюторов.");
  }
  if (report.rows.length > MAX_REPORT_ROWS) throw new Error("sales.error.tooManyRows");
  return report;
}

/** Whether a value read back from the browser's storage is a report in the form the API uses. */
export function isPartnerReport(value: unknown): value is PartnerReport {
  const report = value as Partial<PartnerReport> | null;
  return typeof report === "object" && report !== null
    && typeof report.fileName === "string"
    && typeof report.uploadedAt === "string"
    && typeof report.rowsProcessed === "number"
    && Array.isArray(report.rows)
    && report.rows.every((row) => row && typeof row.day === "string" && typeof row.partner === "string" && typeof row.orders === "number");
}

/**
 * The report an earlier version kept in the browser (chart points under one key for every account), as rows.
 * Its zeros are left out: that version wrote zero both for no orders and for no data.
 */
export function readOldReport(saved: string): PartnerReport | null {
  try {
    const old = JSON.parse(saved) as { fileName: string; uploadedAt: string; rowsProcessed: number; series: SalesSeries[]; points: SalesPoint[] };
    const rows = old.points.flatMap((point) => {
      const time = calendarDay(String(point.period));
      if (time === undefined) return [];
      const day = new Date(time).toISOString().slice(0, 10);
      return old.series.map(({ key, label }) => ({ day, partner: label.slice(0, MAX_NAME), orders: Number(point[key]) })).filter((row) => row.orders > 0);
    });
    return rows.length ? { fileName: old.fileName.slice(0, MAX_FILE_NAME), uploadedAt: old.uploadedAt, rowsProcessed: old.rowsProcessed, rows } : null;
  } catch {
    return null;
  }
}

// Six monthly periods ending with the current month, so the demo never looks stale.
const demoMonths = Array.from({ length: 6 }, (_, index) => {
  const now = new Date();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1));
  return month.toISOString().slice(0, 10);
});

// Neutral names on purpose: the demo must not put invented orders under a real company. Shown through t().
const demoRows: Row[] = [
  [710, 620, 480, 330],
  [770, 690, 530, 370],
  [810, 720, 560, 390],
  [860, 760, 600, 420],
  [940, 830, 650, 450],
  [1010, 900, 700, 480],
].map(([first, second, third, fourth], index) => ({ period: demoMonths[index], "Сеть 1": first, "Сеть 2": second, "Сеть 3": third, "Сеть 4": fourth }));

export const demoSalesReport: SalesReportView = { ...rowsToReport(demoRows, "demo-sales-report.csv"), rowsProcessed: 24 };
