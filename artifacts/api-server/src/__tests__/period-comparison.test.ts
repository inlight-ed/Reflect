/**
 * Periods are calendar days in Almaty, and a comparison exists only when the data covers the whole earlier
 * period. Sales are flat, one 10 000 ₸ order a day, unless a case says otherwise.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adDayInWindow, hasComparison, ordersEnd, overviewMetrics, recommendations, revenueSeries, skuStats, windows, type CatalogItem, type Compare, type OrderLine, type Period } from "../lib/analytics";
import { attentionItems } from "../lib/attention";

const DAY = 86_400_000;
const at = (day: string, time: string) => new Date(`${day}T${time}+05:00`);
const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10);
const order = (day: string, sku = "A", amount = 10_000, time = "15:00:00"): OrderLine =>
  ({ orderCode: `${sku}-${day}-${time}`, orderedAt: at(day, time), sku, productName: sku, quantity: 1, amount, status: "SOLD" });
/** One order a day for `days` days, the last one on `last`. */
const flat = (days: number, last = "2026-12-30", sku = "A", amount = 10_000) => Array.from({ length: days }, (_, i) => order(addDays(last, i - days + 1), sku, amount));
const item = (sku: string): CatalogItem => ({ sku, name: sku, category: null, kaspiCode: null, costPrice: 1_000, stock: 1_000, leadTimeDays: null, commissionPct: 10, stockUpdatedAt: null, logisticsCost: 0 });
const report = (lines: OrderLine[], catalog: CatalogItem[] = [item("A")], period: Period = 30, compare: Compare = "previous") => {
  const now = ordersEnd(lines)!;
  const stats = skuStats(lines, catalog, [], now, period, compare);
  const shop = { revenue: stats.reduce((sum, s) => sum + s.revenue, 0), previousRevenue: stats.reduce((sum, s) => sum + s.previousRevenue, 0) };
  return { now, stats, metrics: overviewMetrics(lines, stats, now, period, compare), actions: recommendations(stats, now), attention: attentionItems(stats, [], shop), series: revenueSeries(lines, now, period, compare), comparable: hasComparison(lines, now, period, compare) };
};
const comparisonActions = (types: string[]) => types.filter((type) => ["SCALE", "DEFEND", "SALES_DROP", "SHOP_SALES_DROP"].includes(type));

describe("a comparison needs the whole earlier period in the data", () => {
  it("flat sales with 45 days of history are not growth", () => {
    const { stats, metrics, actions, series, comparable } = report(flat(45));
    assert.equal(comparable, false);
    assert.deepEqual(metrics.slice(0, 3).map((metric) => metric.changePct), [null, null, null]);
    assert.deepEqual([stats[0]?.trendPct, stats[0]?.previousRevenue, stats[0]?.previousOrders, stats[0]?.opportunity], [null, 0, 0, "WATCH"]);
    assert.deepEqual(comparisonActions(actions.map((action) => action.type)), []);
    assert.ok(series.every((point) => point.previous === null));
  });

  it("60 days of history are enough, 59 are not", () => {
    const full = report(flat(60));
    assert.equal(full.comparable, true);
    assert.equal(full.metrics[0]?.changePct, 0);
    assert.equal(full.series.reduce((sum, point) => sum + (point.previous ?? 0), 0), 300_000);
    assert.equal(report(flat(59)).comparable, false);
  });

  it("a drop against a part-covered period is not reported", () => {
    // 15 strong days in the only half of the earlier period that is known, then 30 weak ones.
    const { actions, attention } = report([...flat(15, "2026-11-30", "A", 100_000), ...flat(30, "2026-12-30")]);
    assert.deepEqual(comparisonActions([...actions.map((action) => action.type), ...attention.map((entry) => entry.type)]), []);
  });

  it("does not call sales steady or growing when there is nothing to compare with", () => {
    const lines = flat(45);
    const stats = skuStats(lines, [{ ...item("A"), stock: 5 }], [], ordersEnd(lines)!, 30, "previous");
    const restock = recommendations(stats, ordersEnd(lines)!).find((action) => action.type === "RESTOCK");
    const met = Object.fromEntries(restock!.confidenceBasis.signals.map((signal) => [signal.key, signal.met]));
    assert.deepEqual([met["demand_growing"], met["trend_consistent"]], [false, false]);
  });

  it("the same period a year ago needs a year of data", () => {
    assert.equal(report(flat(300), undefined, 30, "year").comparable, false);
    assert.equal(report(flat(395), undefined, 30, "year").comparable, true);
  });

  it("a new product in a shop with full history: no trend without earlier sales, real growth with them", () => {
    const shop = flat(90, "2026-12-30", "OLD");
    const first = report([...shop, ...flat(10, "2026-12-30", "NEW")], [item("OLD"), item("NEW")]);
    assert.equal(first.comparable, true);
    assert.equal(first.stats.find((s) => s.sku === "NEW")?.trendPct, null);
    // On sale for 40 days: 10 days of the earlier period against 30 now is money the shop really gained.
    const second = report([...shop, ...flat(40, "2026-12-30", "NEW")], [item("OLD"), item("NEW")]);
    assert.equal(second.stats.find((s) => s.sku === "NEW")?.trendPct, 200);
  });
});

describe("periods are calendar days in Almaty", () => {
  it("an order lands on the day the Kaspi cabinet shows", () => {
    const lines = [...flat(60, "2026-12-29"), order("2026-12-30", "A", 7_000, "00:30:00"), order("2026-12-30", "A", 5_000, "09:00:00"), order("2026-12-29", "A", 1_000, "23:30:00")];
    const { series } = report(lines, undefined, 7);
    assert.deepEqual(series.map((point) => point.period), ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"]);
    assert.deepEqual(series.slice(-2).map((point) => [point.total, point.orders]), [[11_000, 2], [12_000, 2]]);
  });

  it("ends on the last day with data and cuts the comparison at the same time of day", () => {
    const { current, comparison } = windows(at("2026-12-30", "09:00:00"), 7, "previous");
    assert.deepEqual([current.from, comparison.from, comparison.to], [at("2026-12-24", "00:00:00"), at("2026-12-17", "00:00:00"), at("2026-12-23", "09:00:00")]);
    // A morning is compared with a morning: flat days of a 08:00 and a 20:00 order are 0 %, not a fall.
    const lines = Array.from({ length: 20 }, (_, i) => addDays("2026-12-30", -i)).flatMap((day) => (day === "2026-12-30" ? [order(day, "A", 10_000, "08:00:00")] : [order(day, "A", 10_000, "08:00:00"), order(day, "A", 10_000, "20:00:00")]));
    assert.equal(report(lines, undefined, 7).metrics[0]?.changePct, 0);
  });

  it("whole days stay whole when the export has dates without a time", () => {
    const lines = Array.from({ length: 14 }, (_, i) => order(addDays("2026-12-30", -i), "A", 10_000, "12:00:00"));
    const { now, stats, metrics } = report(lines, undefined, 7);
    assert.deepEqual([metrics[0]?.amount, metrics[0]?.changePct, stats[0]?.velocity], [70_000, 0, 1]);
    assert.equal(windows(now, 7, "previous").comparison.to.getTime(), windows(now, 7, "previous").current.from.getTime() - 1);
  });

  it("counts ad spend by the same days", () => {
    const { current } = windows(at("2026-12-30", "18:00:00"), 7, "previous");
    assert.deepEqual(Array.from({ length: 12 }, (_, i) => addDays("2026-12-31", -i)).filter((day) => adDayInWindow(day, current)), ["2026-12-30", "2026-12-29", "2026-12-28", "2026-12-27", "2026-12-26", "2026-12-25", "2026-12-24"]);
  });

  it("spreads sales over the time that has passed, so a morning does not lower the pace", () => {
    // Six whole days and 12 hours of the seventh at 24 units a day, one an hour: 156 units in 6.5 days.
    const now = at("2026-12-30", "12:00:00");
    const lines = Array.from({ length: 24 * 40 }, (_, i) => ({ ...order("2026-12-30"), orderCode: `H${i}`, orderedAt: new Date(now.getTime() - (i + 0.5) * 3_600_000) }));
    const [s] = skuStats(lines, [{ ...item("A"), stock: 48 }], [], now, 7, "previous");
    assert.deepEqual([s?.units, s?.velocity, s?.coverDays, s?.stockoutDate], [156, 24, 2, "2027-01-01"]);
  });

  it("dates the stock-out in Almaty", () => {
    // 30 December 21:00 UTC is already the 31st in Almaty; one day of stock ends on 1 January.
    const now = new Date("2026-12-30T21:00:00Z");
    const [s] = skuStats([{ ...order("2026-12-30"), orderedAt: new Date(now.getTime() - 3_600_000) }], [{ ...item("A"), stock: 1 }], [], now, 30, "previous");
    assert.deepEqual([s?.coverDays, s?.stockoutDate], [1, "2027-01-01"]);
  });
});
