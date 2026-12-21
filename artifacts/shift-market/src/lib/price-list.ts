/**
 * A brand's price list as people keep it: any sheet with a column for the Kaspi code and one for the
 * RRP, headers anywhere in the first rows, title rows above them. A name column is read when present.
 * Rows without a valid code or price are left out and counted, never guessed.
 */
export type PriceRow = { kaspiSku: string; rrp: number; name?: string };
export type PriceList = { rows: PriceRow[]; skipped: number };

const SKU_HEADER = /kaspi|каспи|код|sku|артикул/i;
const RRP_HEADER = /ррц|rrp|рекоменд|retail/i;
const NAME_HEADER = /назв|наимен|товар|name|product/i;
const HEADER_ROWS = 10;

const text = (value: unknown) => (value == null ? '' : String(value)).trim();

/** "6 990 ₸", "6990,50", 6990 → number; anything else → undefined. */
export function parsePrice(value: unknown) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : undefined;
  const cleaned = text(value).replace(/[\s\u00a0\u202f₸тгT]/gi, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return undefined;
  const price = Number(cleaned);
  return price > 0 ? price : undefined;
}

/** A Kaspi card code is 5–12 digits; a spreadsheet may hold it as a number. */
export function parseSku(value: unknown) {
  const sku = typeof value === 'number' && Number.isInteger(value) ? String(value) : text(value);
  return /^\d{5,12}$/.test(sku) ? sku : undefined;
}

/** Null when no sheet has both a code column and an RRP column. */
export function readPriceList(sheets: Array<{ matrix: unknown[][] }>): PriceList | null {
  for (const { matrix } of sheets) {
    for (let headerRow = 0; headerRow < Math.min(HEADER_ROWS, matrix.length); headerRow += 1) {
      const headers = (matrix[headerRow] ?? []).map(text);
      // The RRP column is matched first, so a header like "РРЦ по коду" is not taken for the code.
      const rrpCol = headers.findIndex((header) => RRP_HEADER.test(header));
      const skuCol = headers.findIndex((header, index) => index !== rrpCol && SKU_HEADER.test(header));
      if (skuCol < 0 || rrpCol < 0) continue;
      const nameCol = headers.findIndex((header, index) => index !== skuCol && index !== rrpCol && NAME_HEADER.test(header));
      const rows: PriceRow[] = [];
      let skipped = 0;
      for (const cells of matrix.slice(headerRow + 1)) {
        if (!cells || cells.every((cell) => text(cell) === '')) continue;
        const kaspiSku = parseSku(cells[skuCol]);
        const rrp = parsePrice(cells[rrpCol]);
        if (!kaspiSku || !rrp) {
          skipped += 1;
          continue;
        }
        const name = nameCol >= 0 ? text(cells[nameCol]).slice(0, 120) : '';
        rows.push({ kaspiSku, rrp, ...(name ? { name } : {}) });
      }
      return { rows, skipped };
    }
  }
  return null;
}
