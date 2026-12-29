/**
 * Turns a CSV or Excel file into plain rows, one array per sheet. No DOM access, so it runs
 * the same in the import Web Worker and, as a fallback, on the main thread.
 */
export type RawSheet = { sheet: string; rows: Array<Record<string, unknown>> };

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
const FORMATS = new Set(['csv', 'txt', 'xlsx', 'xls']);

export function fileExtension(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

/** Throws an i18n key when the file cannot be imported at all. */
export function assertImportable(file: { name: string; size: number }) {
  if (file.size > MAX_FILE_BYTES) throw new Error('import.error.tooLarge');
  if (!FORMATS.has(fileExtension(file.name))) throw new Error('import.error.format');
}

/**
 * Picks the delimiter from the first line that has one, ignoring anything inside quotes. A title
 * line above the table ("Прайс-лист L’Oréal") has none, so the header line below it decides.
 */
function detectDelimiter(text: string) {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char in counts) counts[char] += 1;
    else if (!quoted && (char === '\n' || char === '\r') && Object.values(counts).some((count) => count > 0)) break;
  }
  const best = Object.entries(counts).sort((left, right) => right[1] - left[1])[0];
  return best[1] > 0 ? best[0] : ',';
}

/** RFC 4180 style parser: quoted cells may contain delimiters, doubled quotes and line breaks. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let cells: string[] = [];
  let current = '';
  let quoted = false;
  const endRow = () => {
    cells.push(current.trim());
    current = '';
    if (cells.some((cell) => cell !== '')) rows.push(cells);
    cells = [];
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') { current += '"'; index += 1; } else quoted = false;
      } else current += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) { cells.push(current.trim()); current = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      endRow();
    } else current += char;
  }
  endRow();
  return rows;
}

function csvRows(text: string) {
  const [headers = [], ...body] = parseCsv(text);
  return body.map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ''])));
}

/**
 * A date cell holds a calendar date and a clock time without a time zone. SheetJS gives them back as the
 * UTC parts of a Date (`UTC: true` below keeps it from moving them to the browser's zone), so they become
 * text here and never pass through a local time: "2026-08-01", or "2026-08-01 14:30", which the server
 * reads as Almaty time. A cell with only a time has no date and becomes "14:30".
 */
export function cellValue(value: unknown): unknown {
  if (!(value instanceof Date)) return value;
  if (Number.isNaN(value.valueOf())) return '';
  // Excel keeps the time as a fraction of a day, so 10:00 may come out as 09:59:59.999.
  const [day, time] = new Date(Math.round(value.valueOf() / 1000) * 1000).toISOString().split('T') as [string, string];
  if (day < '1900-01-02') return time.slice(0, 5);
  return time.startsWith('00:00:00') ? day : `${day} ${time.slice(0, 5)}`;
}

type Xlsx = typeof import('xlsx');

export async function readWorkbook(file: File) {
  const XLSX = await import('xlsx');
  return { XLSX, workbook: XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true }) };
}

/** Every row of a sheet as a list of cells, dates as text. */
function sheetMatrix(XLSX: Xlsx, sheet: import('xlsx').WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true, UTC: true }).map((row) => Array.from(row, cellValue));
}

/** Finds the header row in sheets that start with a title block (common in marketplace exports). */
function sheetRows(XLSX: Xlsx, sheet: import('xlsx').WorkSheet) {
  const matrix = sheetMatrix(XLSX, sheet);
  let headerIndex = 0;
  for (let index = 0; index < Math.min(matrix.length, 15); index += 1) {
    const filled = (matrix[index] ?? []).filter((cell) => String(cell ?? '').trim()).length;
    if (filled >= 3) { headerIndex = index; break; }
  }
  const headers = (matrix[headerIndex] ?? []).map((cell, index) => String(cell ?? '').trim() || `__EMPTY${index}`);
  return matrix.slice(headerIndex + 1).filter((row) => row.some((cell) => String(cell ?? '').trim())).map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])));
}

export async function parseFile(file: File): Promise<RawSheet[]> {
  assertImportable(file);
  const extension = fileExtension(file.name);
  if (extension === 'csv' || extension === 'txt') return [{ sheet: file.name, rows: csvRows(await file.text()) }];
  const { XLSX, workbook } = await readWorkbook(file);
  return workbook.SheetNames.map((name) => ({ sheet: name, rows: sheetRows(XLSX, workbook.Sheets[name]) })).filter((sheet) => sheet.rows.length > 0);
}

export type RawMatrix = { sheet: string; matrix: unknown[][] };

/**
 * Every sheet as a plain grid, title rows and section rows included. Media plans are laid out
 * for people (titles, merged section headers, totals), so they are read as a grid, not a table.
 */
export async function parseMatrices(file: File): Promise<RawMatrix[]> {
  assertImportable(file);
  const extension = fileExtension(file.name);
  if (extension === 'csv' || extension === 'txt') return [{ sheet: file.name, matrix: parseCsv(await file.text()) }];
  const { XLSX, workbook } = await readWorkbook(file);
  return workbook.SheetNames.map((name) => ({ sheet: name, matrix: sheetMatrix(XLSX, workbook.Sheets[name]!) }));
}
