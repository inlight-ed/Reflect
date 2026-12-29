/**
 * Reference cases for the numbers sellers act on. Each expected value is worked out by hand in
 * the comment next to it, so a formula change that moves a number fails here first.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adDayInWindow, dataCoverage, overviewMetrics, recommendations, skuStats, windows, type CatalogItem, type OrderLine } from "../lib/analytics";

const NOW = new Date("2026-08-18T12:00:00Z");
const day = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * 86_400_000);
const line = (daysAgo: number, sku: string, amount: number, quantity = 1, status = "SOLD", orderCode = `O-${sku}-${daysAgo}-${amount}-${status}`): OrderLine =>
  ({ orderCode, orderedAt: day(daysAgo), sku, productName: sku, quantity, amount, status });
const item = (sku: string, extra: Partial<CatalogItem> = {}): CatalogItem =>
  ({ sku, name: sku, category: null, kaspiCode: null, costPrice: null, stock: null, leadTimeDays: null, commissionPct: null, stockUpdatedAt: null, ...extra });

describe("windows", () => {
  it("compares with the previous period or the same period a year ago", () => {
    const previous = windows(NOW, 30, "previous");
    // 18 August 17:00 in Almaty: calendar days from 20 July, and the 30 days before cut at the same 17:00.
    assert.equal(previous.current.from.getTime(), Date.parse("2026-07-20T00:00:00+05:00"));
    assert.equal(NOW.getTime() - previous.comparison.to.getTime(), 30 * 86_400_000);
    assert.equal(previous.current.from.getTime() - previous.comparison.from.getTime(), 30 * 86_400_000);
    const year = windows(NOW, 30, "year");
    assert.equal(NOW.getTime() - year.comparison.to.getTime(), 365 * 86_400_000);
  });
});

describe("adDayInWindow", () => {
  const { current } = windows(NOW, 30, "previous");
  const iso = (daysAgo: number) => day(daysAgo).toISOString().slice(0, 10);
  it("gives a 30-day window exactly 30 days of ad spend", () => {
    const counted = Array.from({ length: 40 }, (_, i) => iso(i)).filter((d) => adDayInWindow(d, current));
    assert.equal(counted.length, 30);
  });
  it("leaves out today's spend until today's midday has passed", () => {
    assert.equal(adDayInWindow(iso(0), windows(new Date("2026-08-18T11:00:00+05:00"), 30, "previous").current), false);
    assert.equal(adDayInWindow(iso(0), windows(new Date("2026-08-18T13:00:00+05:00"), 30, "previous").current), true);
  });
});

describe("skuStats", () => {
  // 10 sales of 10 000 ₸ in the last 30 days, cost 6 000, commission 10 %:
  // unit margin = 10 000 × 0.9 − 6 000 = 3 000; margin % = 30 %; break-even ROAS = 1 / 0.3 = 3.33.
  const lines = Array.from({ length: 10 }, (_, i) => line(i + 1, "A", 10_000));
  const stats = skuStats(lines, [item("A", { costPrice: 6_000, commissionPct: 10, stock: 20 })], [{ day: day(5).toISOString().slice(0, 10), sku: "A", channel: "Kaspi", spend: 25_000 }], NOW, 30, "previous");
  const a = stats.find((s) => s.sku === "A")!;

  it("calculates revenue, margin and ROAS", () => {
    assert.equal(a.revenue, 100_000);
    assert.equal(a.unitMargin, 3_000);
    assert.equal(a.marginPct, 0.3);
    assert.equal(a.roas, 4); // 100 000 / 25 000
    assert.equal(a.breakevenRoas, 3.33);
  });

  it("forecasts stock from average sales", () => {
    // History is 10 days, so velocity = 10 units / 10 days = 1 per day; 20 in stock → 20 days.
    assert.equal(a.velocity, 1);
    assert.equal(a.coverDays, 20);
    // Reorder covers lead time 14 + safety 7 = 21 days: 21 − 20 = 1.
    assert.equal(a.reorderQty, 1);
    assert.equal(a.stockoutDate, "2026-09-07");
  });

  it("counts a first sale today as one day of history, not the whole period", () => {
    // 6 units sold in the last hours, 10 in stock: 6 a day, so stock lasts under 2 days.
    const fresh = [{ ...line(0, "NEW", 18_000, 6), orderedAt: new Date(NOW.getTime() - 3 * 3_600_000) }];
    const [s] = skuStats(fresh, [item("NEW", { stock: 10 })], [], NOW, 30, "previous");
    assert.equal(s?.velocity, 6);
    assert.equal(s?.coverDays, 1.7);
    assert.equal(s?.reorderQty, 6 * 21 - 10);
  });

  it("uses the default commission and says so when none is entered", () => {
    const [b] = skuStats([line(1, "B", 1_000)], [item("B", { costPrice: 500 })], [], NOW, 30, "previous");
    assert.equal(b!.commissionAssumed, true);
    assert.equal(b!.commissionPct, 12);
    assert.equal(b!.unitMargin, 380); // 1 000 × 0.88 − 500
  });

  it("does not count cancelled or returned orders as revenue, but tracks the return rate", () => {
    const [c] = skuStats([line(1, "C", 1_000), line(2, "C", 1_000, 1, "RETURNED"), line(3, "C", 1_000, 1, "CANCELLED"), line(4, "C", 1_000, 1, "PENDING")], [], [], NOW, 30, "previous");
    assert.equal(c!.revenue, 2_000); // SOLD + PENDING
    // 1 returned of 2 delivered (SOLD + RETURNED); the cancelled and pending lines never reached a buyer.
    assert.equal(c!.returnRate, 0.5);
  });

  it("has no return rate while nothing has been delivered yet", () => {
    const [p] = skuStats([line(1, "P", 1_000, 1, "PENDING"), line(2, "P", 1_000, 1, "CANCELLED")], [], [], NOW, 30, "previous");
    assert.equal(p!.returnRate, null);
  });

  it("flags returns above 10 % of deliveries even when cancellations would have diluted them", () => {
    // 8 sold, 2 returned, 10 cancelled: 2 / 10 deliveries = 20 % (counting all 20 lines would say 10 % and miss it).
    const lines = [
      ...Array.from({ length: 8 }, (_, i) => line(i + 1, "R2", 1_000)),
      ...Array.from({ length: 2 }, (_, i) => line(i + 10, "R2", 1_000, 1, "RETURNED")),
      ...Array.from({ length: 10 }, (_, i) => line(i + 12, "R2", 1_000, 1, "CANCELLED")),
    ];
    const [r] = skuStats(lines, [item("R2", { costPrice: 100, commissionPct: 10 })], [], NOW, 30, "previous");
    assert.equal(r!.returnRate, 0.2);
    assert.equal(r!.opportunity, "FIX");
  });

  it("leaves margin empty without a cost price instead of guessing", () => {
    const [d] = skuStats([line(1, "D", 1_000)], [], [], NOW, 30, "previous");
    assert.equal(d!.marginPct, null);
    assert.equal(d!.breakevenRoas, null);
  });

  it("returns null trend when there is nothing to compare with", () => {
    const [e] = skuStats([line(1, "E", 1_000)], [], [], NOW, 30, "previous");
    assert.equal(e!.trendPct, null);
  });
});

describe("recommendations", () => {
  it("asks to restock when stock runs out before a new delivery can arrive", () => {
    const lines = Array.from({ length: 30 }, (_, i) => line(i + 1, "R", 5_000, 2));
    const stats = skuStats(lines, [item("R", { stock: 10, costPrice: 2_000, commissionPct: 10, stockUpdatedAt: day(0) })], [], NOW, 30, "previous");
    const actions = recommendations(stats, NOW);
    assert.equal(actions[0]?.type, "RESTOCK");
    assert.ok(actions[0]!.confidence >= 50 && actions[0]!.confidence <= 90);
  });

  it("never shows more than two actions of one kind or one per product", () => {
    const lines = ["A", "B", "C", "D"].flatMap((sku) => Array.from({ length: 30 }, (_, i) => line(i + 1, sku, 5_000, 2)));
    const stats = skuStats(lines, ["A", "B", "C", "D"].map((sku) => item(sku, { stock: 5, costPrice: 1_000 })), [], NOW, 30, "previous");
    const actions = recommendations(stats, NOW);
    assert.ok(actions.filter((action) => action.type === "RESTOCK").length <= 2);
    assert.equal(new Set(actions.map((action) => action.sku)).size, actions.length);
  });
});

describe("dataCoverage", () => {
  it("weights missing cost prices by revenue", () => {
    // A: 80 000 ₸ with cost, B: 20 000 ₸ without → 80 %.
    const stats = skuStats([line(1, "A", 80_000), line(2, "B", 20_000)], [item("A", { costPrice: 1 }), item("B")], [], NOW, 30, "previous");
    const coverage = dataCoverage(stats, [line(1, "A", 80_000), line(2, "B", 20_000)]);
    assert.equal(coverage.costCoveragePct, 80);
    assert.equal(coverage.stockCoveragePct, 0);
    assert.equal(coverage.lastOrderAt, day(1).toISOString());
  });

  it("is null without sales", () => {
    assert.equal(dataCoverage([], []).costCoveragePct, null);
  });

  it("marks profit as an estimate when the commission is assumed or costs are missing", () => {
    const lines = [line(1, "A", 10_000), line(2, "B", 5_000)];
    const profit = (catalog: CatalogItem[]) => overviewMetrics(lines, skuStats(lines, catalog, [], NOW, 30, "previous"), NOW, 30, "previous").find((m) => m.label === "metric.netProfit");
    const full = { commissionPct: 10, logisticsCost: 500 };
    assert.equal(profit([item("A", { costPrice: 4_000, ...full }), item("B", { costPrice: 2_000, ...full })])?.estimated, false);
    assert.equal(profit([item("A", { costPrice: 4_000, logisticsCost: 500 }), item("B", { costPrice: 2_000, ...full })])?.estimated, true, "default commission");
    assert.equal(profit([item("A", { costPrice: 4_000, ...full }), item("B")])?.estimated, true, "B has no cost price");
    assert.equal(profit([item("A", { costPrice: 4_000, commissionPct: 10 }), item("B", { costPrice: 2_000, ...full })])?.estimated, true, "A has no logistics");
  });

  it("takes logistics, other costs and the product's ads out of profit, and says what was missing", () => {
    // 2 × 10 000 ₸, commission 10 %, cost 5 000, logistics 700, packaging 300: 10 000 × 0.9 − 6 000 = 3 000 a unit.
    const lines = [line(1, "P", 10_000), line(2, "P", 10_000)];
    const ads = [{ day: day(1).toISOString().slice(0, 10), sku: "P", channel: "Kaspi", spend: 1_500 }];
    const [p] = skuStats(lines, [item("P", { costPrice: 5_000, commissionPct: 10, logisticsCost: 700, otherCost: 300 })], ads, NOW, 30, "previous");
    assert.equal(p?.unitMargin, 3_000);
    assert.equal(p?.netProfit, 2 * 3_000 - 1_500);
    assert.deepEqual(p?.missingCosts, []);
    const [q] = skuStats(lines, [item("P", { costPrice: 5_000 })], [], NOW, 30, "previous");
    assert.deepEqual(q?.missingCosts, ["COMMISSION", "LOGISTICS"]);
    const [r] = skuStats(lines, [], [], NOW, 30, "previous");
    assert.equal(r?.netProfit, null);
    assert.deepEqual(r?.missingCosts, ["COST", "COMMISSION", "LOGISTICS"]);
  });
});
