import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { mergeAdRows, normalizeOrders, normalizeStatus, parseDate } from "../lib/user-data";

describe("normalizeStatus", () => {
  it("maps Kaspi and spreadsheet statuses in three languages", () => {
    assert.equal(normalizeStatus("Выдан"), "SOLD");
    assert.equal(normalizeStatus("Берілді"), "SOLD");
    assert.equal(normalizeStatus("Completed"), "SOLD");
    assert.equal(normalizeStatus("Отменён"), "CANCELLED");
    assert.equal(normalizeStatus("Возврат"), "RETURNED");
    assert.equal(normalizeStatus("KASPI_DELIVERY_RETURN_REQUESTED"), "RETURNED");
    assert.equal(normalizeStatus("Ожидает отправки"), "PENDING");
    assert.equal(normalizeStatus(""), "SOLD");
  });
});

describe("normalizeOrders", () => {
  const rows = [
    { orderCode: "100", orderedAt: "15.08.2026 14:30", sku: "A", quantity: 1, amount: 5000, status: "Выдан" },
    { orderCode: "100", orderedAt: "15.08.2026 14:30", sku: "A", quantity: 1, amount: 5000, status: "Выдан" },
    { orderedAt: "2026-08-14", sku: "B", quantity: 2, amount: 3000 },
  ];

  it("keys lines so that importing the same file twice does not double revenue", () => {
    const first = normalizeOrders(rows, "FILE").map((row) => `${row.orderCode}|${row.lineKey}`);
    const second = normalizeOrders(rows, "FILE").map((row) => `${row.orderCode}|${row.lineKey}`);
    assert.deepEqual(first, second);
    // Two identical lines in one order are two items, not a duplicate.
    assert.equal(new Set(first).size, 3);
  });

  it("reads dd.mm.yyyy as Almaty time", () => {
    const [row] = normalizeOrders([rows[0]!], "FILE");
    assert.equal(row!.orderedAt.toISOString(), "2026-08-15T09:30:00.000Z");
  });

  it("drops rows without date, SKU or amount and dates in the future", () => {
    const result = normalizeOrders([
      { orderedAt: "", sku: "A", quantity: 1, amount: 1 },
      { orderedAt: "2026-08-01", sku: " ", quantity: 1, amount: 1 },
      { orderedAt: "2026-08-01", sku: "A", quantity: 1, amount: Number.NaN },
      { orderedAt: "2099-01-01", sku: "A", quantity: 1, amount: 1 },
    ], "FILE");
    assert.equal(result.length, 0);
  });
});

describe("parseDate", () => {
  it("returns undefined for dates that do not exist instead of an Invalid Date or a shifted day", () => {
    for (const text of ["01.13.2026", "13.13.2026", "31.02.2026", "30.02.2026", "31.04.2026", "2026-02-31", "2026-13-01", "15.08.2026 25:00", "15.08.2026 10:75", "not a date"]) {
      assert.equal(parseDate(text), undefined, text);
    }
  });

  it("keeps valid dates, including 29 February in a leap year", () => {
    assert.equal(parseDate("29.02.2028")?.toISOString(), "2028-02-29T07:00:00.000Z");
    assert.equal(parseDate("2026-08-14")?.toISOString(), "2026-08-14T07:00:00.000Z");
    assert.equal(parseDate("15.08.2026 14:30")?.toISOString(), "2026-08-15T09:30:00.000Z");
  });
});

describe("parseDate does not depend on the server's time zone", () => {
  const original = process.env["TZ"];
  after(() => { if (original === undefined) delete process.env["TZ"]; else process.env["TZ"] = original; });
  for (const zone of ["Asia/Almaty", "UTC", "America/New_York"]) {
    it(`reads a date and time without a zone as Almaty time under ${zone}`, () => {
      process.env["TZ"] = zone;
      assert.equal(parseDate("2026-08-15 14:30")?.toISOString(), "2026-08-15T09:30:00.000Z");
      assert.equal(parseDate("2026-08-15T14:30:59")?.toISOString(), "2026-08-15T09:30:00.000Z");
      // An explicit zone still wins: Kaspi API orders come as UTC instants.
      assert.equal(parseDate("2026-08-15T14:30:00.000Z")?.toISOString(), "2026-08-15T14:30:00.000Z");
      assert.equal(parseDate("2026-02-31 14:30"), undefined);
    });
  }
});

describe("mergeAdRows", () => {
  it("adds up equal day, SKU and channel, counts every row read and keeps the Almaty day", () => {
    const { rows, read } = mergeAdRows([
      { day: "2026-08-15", sku: "A", channel: "Kaspi", spend: 100 },
      { day: "15.08.2026 02:00", sku: " A ", channel: "Kaspi", spend: 50 },
      { day: "2026-08-15", spend: 7 },
      { day: "2026-08-15", spend: -1 },
      { day: "31.02.2026", spend: 1 },
    ]);
    assert.deepEqual(rows, [{ day: "2026-08-15", sku: "A", channel: "Kaspi", spend: 150 }, { day: "2026-08-15", sku: "", channel: "", spend: 7 }]);
    assert.equal(read, 3);
  });
});

describe("normalizeOrders with bad dates", () => {
  it("skips the bad row and keeps the rest instead of throwing", () => {
    const result = normalizeOrders([
      { orderCode: "1", orderedAt: "01.13.2026", sku: "A", quantity: 1, amount: 100 },
      { orderCode: "2", orderedAt: "31.02.2026", sku: "A", quantity: 1, amount: 100 },
      { orderCode: "3", orderedAt: "15.08.2026", sku: "A", quantity: 1, amount: 100 },
    ], "FILE");
    assert.deepEqual(result.map((row) => row.orderCode), ["3"]);
  });
});
