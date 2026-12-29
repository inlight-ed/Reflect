/**
 * Before / during / after a campaign, a recommendation or a card change. Sales are 10 000 ₸ a day unless
 * a case says otherwise, so every expected figure can be checked by hand.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { beforeAfter, campaignImpact, ordersEnd, type OrderLine } from "../lib/analytics";

const DAY = 86_400_000;
const midnight = (day: string) => new Date(`${day}T00:00:00+05:00`);
const lastSecond = (day: string) => new Date(`${day}T23:59:59+05:00`);
const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10);

/** One order a day at 15:00 Almaty, `amount(day)` ₸ each, from the first to the last day inclusive. */
function daily(from: string, to: string, amount: (day: string) => number = () => 10_000, time = "15:00:00"): OrderLine[] {
  const lines: OrderLine[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    lines.push({ orderCode: `O-${day}`, orderedAt: new Date(`${day}T${time}+05:00`), sku: "A", productName: "A", quantity: 1, amount: amount(day), status: "SOLD" });
  }
  return lines;
}
const during = (start: string, end: string, inside: number, outside = 10_000) => (day: string) => (day >= start && day <= end ? inside : outside);
const impact = (lines: OrderLine[], start: string, end: string, asOf: Date, overlapping = false) => campaignImpact(lines, midnight(start), lastSecond(end), asOf, overlapping);
const period = (result: ReturnType<typeof campaignImpact>, label: string) => result.periods.find((item) => item.label === label);

describe("campaignImpact", () => {
  it("measures a one-day campaign over one day, and as long after it", () => {
    const result = impact(daily("2026-07-01", "2026-08-31", during("2026-08-10", "2026-08-10", 20_000)), "2026-08-10", "2026-08-10", midnight("2026-09-01"));
    assert.equal(period(result, "DURING")?.gmv, 20_000);
    assert.equal(period(result, "DURING")?.growth, 100);
    assert.equal(period(result, "AFTER")?.gmv, 10_000);
    assert.equal(period(result, "AFTER")?.growth, 0);
    assert.equal(result.incremental, 10_000);
  });

  it("measures a five-day campaign over five days, and five days after it", () => {
    const result = impact(daily("2026-07-01", "2026-08-31", during("2026-08-10", "2026-08-14", 20_000)), "2026-08-10", "2026-08-14", midnight("2026-09-01"));
    assert.deepEqual(result.periods.map((item) => [item.label, item.orders, item.days, item.partial]), [["BEFORE", 14, 14, false], ["DURING", 5, 5, false], ["AFTER", 5, 5, false]]);
    assert.equal(result.incremental, 50_000);
    assert.equal(result.confidenceBasis?.signals.find((signal) => signal.key === "campaign_finished")?.met, true);
  });

  it("measures only the days the data covers and marks them as partial", () => {
    // Ten days of doubled sales, but the file ends in the middle of the fifth: four whole days are known.
    const lines = daily("2026-07-01", "2026-08-14", during("2026-08-10", "2026-08-19", 20_000));
    const result = impact(lines, "2026-08-10", "2026-08-19", new Date(lines.at(-1)!.orderedAt.getTime() + 1));
    assert.deepEqual([period(result, "DURING")?.growth, period(result, "DURING")?.days, period(result, "DURING")?.plannedDays, period(result, "DURING")?.partial], [100, 4, 10, true]);
    assert.equal(period(result, "AFTER"), undefined);
    assert.equal(result.incremental, 40_000);
    assert.equal(result.confidenceBasis?.signals.find((signal) => signal.key === "campaign_finished")?.met, false);
  });

  it("marks the time after a campaign as partial while it is still coming in", () => {
    const lines = daily("2026-07-01", "2026-08-16", during("2026-08-10", "2026-08-14", 20_000));
    const result = impact(lines, "2026-08-10", "2026-08-14", midnight("2026-08-17"));
    assert.deepEqual([period(result, "AFTER")?.days, period(result, "AFTER")?.plannedDays, period(result, "AFTER")?.partial, period(result, "AFTER")?.growth], [2, 5, true, 0]);
  });

  it("gives no estimate when the data starts less than 14 days before the campaign", () => {
    // Flat sales with three days of history used to read as +366.7 % and 628 572 ₸ of extra sales.
    const result = impact(daily("2026-08-07", "2026-08-31"), "2026-08-10", "2026-08-20", midnight("2026-09-01"));
    assert.equal(result.noEstimate, "SHORT_HISTORY");
    assert.equal(result.incremental, null);
    assert.equal(result.confidence, null);
    assert.equal(result.confidenceBasis, undefined);
    assert.equal(result.baseline, null);
    assert.deepEqual([period(result, "BEFORE")?.days, period(result, "BEFORE")?.partial, period(result, "BEFORE")?.gmv], [3, true, 30_000]);
    assert.equal(period(result, "DURING")?.growth, null);
    // Exactly 14 days of history are enough, whatever the time of the first order.
    assert.equal(impact(daily("2026-07-27", "2026-08-31"), "2026-08-10", "2026-08-20", midnight("2026-09-01")).incremental, 0);
  });

  it("gives no estimate and no confidence without orders, without sales before, or before the data reaches the campaign", () => {
    const none = impact([], "2026-08-10", "2026-08-20", midnight("2026-09-01"));
    assert.deepEqual([none.noEstimate, none.incremental, none.confidence, none.periods], ["NO_ORDERS", null, null, []]);
    const quiet = impact(daily("2026-07-01", "2026-08-31", during("2026-07-05", "2026-08-09", 0)), "2026-08-10", "2026-08-20", midnight("2026-09-01"));
    assert.deepEqual([quiet.noEstimate, quiet.incremental, quiet.confidence, period(quiet, "DURING")?.growth], ["NO_SALES_BEFORE", null, null, null]);
    const early = impact(daily("2026-07-01", "2026-08-05"), "2026-08-10", "2026-08-20", midnight("2026-08-06"));
    assert.deepEqual([early.noEstimate, early.incremental, early.confidence, period(early, "DURING")], ["NO_COVERED_DAYS", null, null, undefined]);
  });

  it("needs a real direction for a consistent trend", () => {
    const flat = impact(daily("2026-07-01", "2026-08-31"), "2026-08-10", "2026-08-14", midnight("2026-09-01"));
    assert.equal(flat.confidenceBasis?.signals.find((signal) => signal.key === "trend_consistent")?.met, false);
    const up = impact(daily("2026-07-01", "2026-08-31", during("2026-08-10", "2026-08-31", 20_000)), "2026-08-10", "2026-08-14", midnight("2026-09-01"));
    assert.equal(up.confidenceBasis?.signals.find((signal) => signal.key === "trend_consistent")?.met, true);
  });

  it("shows a loss as a loss", () => {
    const result = impact(daily("2026-07-01", "2026-08-31", during("2026-08-10", "2026-08-14", 5_000)), "2026-08-10", "2026-08-14", midnight("2026-09-01"));
    assert.equal(result.incremental, -25_000);
    assert.equal(period(result, "DURING")?.growth, -50);
  });
});

describe("beforeAfter", () => {
  const at = new Date("2026-08-10T10:00:00+05:00");
  it("has no figure after an event the data does not reach by a whole day", () => {
    const lines = daily("2026-07-01", "2026-08-10");
    assert.deepEqual(beforeAfter(lines, at, new Date(lines.at(-1)!.orderedAt.getTime() + 1), "A"), { beforePerDay: 10_000, afterPerDay: null, changePct: null, daysAfter: 0 });
  });
  it("averages the days after an event over the days the data covers", () => {
    const lines = daily("2026-07-01", "2026-08-13", during("2026-08-10", "2026-08-13", 20_000));
    assert.deepEqual(beforeAfter(lines, at, new Date(lines.at(-1)!.orderedAt.getTime() + 1), "A"), { beforePerDay: 10_000, afterPerDay: 20_000, changePct: 100, daysAfter: 3 });
  });
  it("has nothing to compare with when the data starts less than 14 days before the event", () => {
    assert.deepEqual(beforeAfter(daily("2026-08-07", "2026-08-31"), at, midnight("2026-09-01"), "A"), { beforePerDay: null, afterPerDay: 10_000, changePct: null, daysAfter: 14 });
    assert.equal(beforeAfter([], at, midnight("2026-09-01")).beforePerDay, null);
  });
  it("averages the days before over what is known when the data stops short of the event", () => {
    // The verdict is given two days after the file ends: 12 known days of 10 000 ₸, not 120 000 / 14.
    const lines = daily("2026-07-01", "2026-08-07");
    assert.equal(beforeAfter(lines, at, midnight("2026-08-08"), "A").beforePerDay, 10_000);
  });
});

describe("ordersEnd", () => {
  it("is just after the last order, or the end of its day when the file has dates without a time", () => {
    assert.equal(ordersEnd([]), null);
    const timed = daily("2026-08-01", "2026-08-03");
    assert.equal(ordersEnd(timed)?.getTime(), timed.at(-1)!.orderedAt.getTime() + 1);
    // A date without a time is stored as noon: the day is there in full.
    assert.equal(ordersEnd(daily("2026-08-01", "2026-08-03", undefined, "12:00:00"))?.getTime(), midnight("2026-08-04").getTime() - 1);
    const mixed = [...daily("2026-08-01", "2026-08-03", undefined, "12:00:00"), ...daily("2026-08-03", "2026-08-03", undefined, "09:30:00")];
    assert.equal(ordersEnd(mixed)?.getTime(), new Date("2026-08-03T12:00:00+05:00").getTime() + 1);
  });
});
