import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AdRowInput, OrderRowInput } from '@workspace/api-client-react';
import { buildRows, detect, importChunks } from '../lib/importer';

const ads = (rows: AdRowInput[], size: number) => importChunks({ ads: rows, valid: rows.length }, size);
const orders = (rows: OrderRowInput[], size: number) => importChunks({ orders: rows, valid: rows.length }, size);
const order = (orderCode: string | null, sku: string, amount = 100, orderedAt = '2026-08-01'): OrderRowInput => ({ orderCode, orderedAt, sku, quantity: 1, amount });

/** What the server does: each request replaces the stored value of a key, so a key must come in one request. */
function stored<T>(chunks: T[][], keyOf: (row: T) => string, valueOf: (row: T) => number) {
  const result = new Map<string, number>();
  for (const chunk of chunks) {
    const request = new Map<string, number>();
    for (const row of chunk) request.set(keyOf(row), (request.get(keyOf(row)) ?? 0) + valueOf(row));
    for (const [key, value] of request) result.set(key, value);
  }
  return [...result.values()].reduce((sum, value) => sum + value, 0);
}

describe('importChunks: ad spend', () => {
  it('adds up equal day, SKU and channel before sending: 6000 rows of 1 are 6000, not 1000', () => {
    const { chunks, merged } = ads(Array.from({ length: 6000 }, () => ({ day: '2026-08-01', sku: null, channel: 'Kaspi', spend: 1 })), 5000);
    assert.deepEqual(chunks, [[{ day: '2026-08-01', sku: null, channel: 'Kaspi', spend: 6000 }]]);
    assert.equal(merged, 5999);
  });

  it('knows one day written in two ways, and leaves rows the server refuses as they are', () => {
    const { chunks, merged } = ads([
      { day: '2026-08-01', sku: 'A', spend: 1 },
      { day: '01.08.2026', sku: ' A ', channel: '', spend: 2 },
      { day: '01.08.2026 02:00', sku: 'A', spend: 4 },
      { day: '2026-08-01', sku: 'A', spend: -5 },
      { day: '31.02.2026', sku: 'A', spend: 1 },
      { day: '03.03.2026', sku: 'A', spend: 1 },
    ], 5000);
    assert.deepEqual(chunks[0]!.map((row) => (row as AdRowInput).spend), [7, -5, 1, 1]);
    assert.equal(merged, 2);
  });
});

describe('importChunks: orders', () => {
  it('sends repeated lines of one order together, even when they are far apart in the file', () => {
    const rows = [order('1', 'A'), ...Array.from({ length: 9 }, (_, i) => order(String(i + 10), 'B')), order('1', 'A')];
    const { chunks } = orders(rows, 5);
    assert.equal(stored(chunks as OrderRowInput[][], (row) => `${row.orderCode}|${row.sku}`, () => 1), rows.length);
    assert.equal(chunks.flat().length, rows.length);
    assert.ok(chunks.every((chunk) => chunk.length <= 5));
  });

  it('sends identical rows without an order code together, on the day the server uses for them', () => {
    // 02:00 in Almaty is still the previous day in UTC, the day the server puts in the made-up code.
    const rows = [order(null, 'A', 100, '14.08.2026 20:00'), order('5', 'B'), order('6', 'B'), order(null, 'A', 100, '2026-08-15 02:00')];
    const { chunks } = orders(rows, 2);
    assert.ok(chunks.some((chunk) => chunk.filter((row) => (row as OrderRowInput).sku === 'A').length === 2));
  });

  it('gives the same requests for the same file, so importing it again changes nothing', () => {
    const rows = Array.from({ length: 50 }, (_, i) => order(i % 3 ? String(i % 7) : null, `S${i % 4}`));
    assert.deepEqual(orders(rows, 10), orders(rows, 10));
  });
});

describe('orders without a number', () => {
  it('counts rows that will get a made-up order code', () => {
    const rows = [{ Дата: '01.08.2026', Артикул: 'A', Количество: '1', Сумма: '100' }, { Дата: '02.08.2026', Артикул: 'A', Количество: '1', Сумма: '100' }];
    assert.equal(buildRows(detect('Продажи', rows)).withoutCode, 2);
    assert.equal(buildRows(detect('Продажи', rows.map((row, i) => ({ '№ заказа': i ? '' : '7', ...row })))).withoutCode, 1);
  });
});
