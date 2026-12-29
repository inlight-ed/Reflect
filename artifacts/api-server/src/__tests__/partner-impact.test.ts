/**
 * Campaign impact from the partners' report. Every partner has 10 orders a day unless a case says otherwise,
 * so each expected figure can be checked by hand. The campaign runs from 10 to 14 August.
 */
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { register } from "../lib/auth";
import { partnerCampaignImpact } from "../lib/partner-impact";
import { replacePartnerReport, type PartnerRow } from "../lib/partner-report";
import { importOrders } from "../lib/user-data";
import { createUserCampaign, userExternalMedia } from "../lib/workspace";
import { createWorkspace } from "../lib/workspaces";
import { deleteAccountForTests } from "./helpers";

const DAY = 86_400_000;
const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10);
const daily = (partner: string, from: string, to: string, orders: (day: string) => number | null = () => 10, step = 1) => {
  const rows: PartnerRow[] = [];
  for (let day = from; day <= to; day = addDays(day, step)) {
    const value = orders(day);
    if (value !== null) rows.push({ day, partner, orders: value });
  }
  return rows;
};
const [START, END] = ["2026-08-10", "2026-08-14"];
const doubled = (day: string) => (day >= START && day <= END ? 20 : 10);
const report = (rows: PartnerRow[], uploadedAt = "2026-09-20T10:00:00+05:00") => ({ fileName: "p.csv", rowsProcessed: rows.length, uploadedAt, rows });
const impact = (rows: PartnerRow[], uploadedAt?: string) => partnerCampaignImpact(report(rows, uploadedAt), START, END, false);
const orders = (result: ReturnType<typeof impact>) => result.partnerOrders;

describe("partnerCampaignImpact", () => {
  it("compares orders a day before, during and after, and gives no money", () => {
    const result = impact([...daily("A", "2026-07-01", "2026-08-31", doubled), ...daily("B", "2026-07-01", "2026-08-31")]);
    assert.deepEqual(orders(result)?.periods.map((item) => [item.label, item.orders, item.perDay, item.growth, item.days, item.partial]), [["BEFORE", 280, 20, 0, 14, false], ["DURING", 150, 30, 50, 5, false], ["AFTER", 100, 20, 0, 5, false]]);
    assert.deepEqual([orders(result)?.baseline, orders(result)?.incremental, orders(result)?.partners, orders(result)?.leftOut], [280, 50, ["A", "B"], []]);
    assert.deepEqual([result.incremental, result.baseline, result.periods], [null, null, []]);
    assert.equal(result.confidenceBasis?.signals.find((signal) => signal.key === "campaign_finished")?.met, true);
  });

  it("does not read a partner that stopped sending data as a fall", () => {
    // B sends nothing from 12 August: added up as they are, the orders would fall from 20 to 14 a day.
    const result = impact([...daily("A", "2026-07-01", "2026-08-31"), ...daily("B", "2026-07-01", "2026-08-11")]);
    assert.deepEqual([orders(result)?.partners, orders(result)?.leftOut, orders(result)?.incremental], [["A"], ["B"], 0]);
  });

  it("does not read a partner that joined before the start as growth, nor one missing day", () => {
    const skipped = (day: string) => (day === "2026-08-01" ? null : 10);
    const result = impact([...daily("A", "2026-07-01", "2026-08-31"), ...daily("New", "2026-08-05", "2026-08-31"), ...daily("Gap", "2026-07-01", "2026-08-31", skipped), ...daily("Gone", "2026-07-01", "2026-07-10")]);
    assert.deepEqual([orders(result)?.partners, orders(result)?.leftOut, orders(result)?.incremental], [["A"], ["New", "Gap"], 0]);
    assert.equal(impact(daily("Gap", "2026-07-01", "2026-08-31", skipped)).noEstimate, "PARTNER_GAPS");
  });

  it("counts a zero written in the file as a day without orders", () => {
    const result = impact(daily("A", "2026-07-01", "2026-08-31", (day) => (day === "2026-08-12" ? 0 : 10)));
    assert.equal(orders(result)?.incremental, -10);
  });

  it("gives no estimate from weeks, months or a single day", () => {
    const from = "2026-01-05";
    assert.equal(impact(daily("A", from, "2026-08-31", () => 70, 7)).noEstimate, "PARTNER_NOT_DAILY");
    assert.equal(impact(["2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01"].map((day) => ({ day, partner: "A", orders: 300 }))).noEstimate, "PARTNER_NOT_DAILY");
    assert.equal(impact([{ day: START, partner: "A", orders: 300 }]).noEstimate, "PARTNER_NOT_DAILY");
    // A weekly partner next to a daily one is left out, not spread over the days.
    const mixed = impact([...daily("A", "2026-07-01", "2026-08-31", doubled), ...daily("W", "2026-06-29", "2026-08-31", () => 70, 7)]);
    assert.deepEqual([orders(mixed)?.partners, orders(mixed)?.leftOut, orders(mixed)?.incremental], [["A"], ["W"], 50]);
  });

  it("measures only whole covered days and marks them as partial", () => {
    const result = impact(daily("A", "2026-07-01", "2026-08-12", doubled));
    assert.deepEqual(orders(result)?.periods.at(-1), { label: "DURING", orders: 60, perDay: 20, growth: 100, days: 3, plannedDays: 5, partial: true });
    assert.equal(orders(result)?.incremental, 30);
    assert.equal(result.confidenceBasis?.signals.find((signal) => signal.key === "campaign_finished")?.met, false);
    // Uploaded in the middle of 12 August: that day is not whole yet.
    assert.equal(orders(impact(daily("A", "2026-07-01", "2026-08-12", doubled), "2026-08-12T15:00:00+05:00"))?.periods.at(-1)?.days, 2);
    // The time after ends at the first day a counted partner does not cover.
    const after = impact([...daily("A", "2026-07-01", "2026-08-31"), ...daily("B", "2026-07-01", "2026-08-16")]);
    assert.deepEqual([orders(after)?.partners, orders(after)?.periods.at(-1)?.label, orders(after)?.periods.at(-1)?.days], [["A", "B"], "AFTER", 2]);
  });

  it("says why there is no estimate", () => {
    assert.equal(partnerCampaignImpact(null, START, END, false).noEstimate, "NO_PARTNER_REPORT");
    assert.equal(impact(daily("A", "2026-07-28", "2026-08-31")).noEstimate, "SHORT_HISTORY");
    assert.ok(orders(impact(daily("A", "2026-07-27", "2026-08-31"))), "exactly 14 days before are enough");
    assert.equal(impact(daily("A", "2026-07-01", "2026-08-09")).noEstimate, "NO_COVERED_DAYS");
    assert.equal(impact(daily("A", "2026-07-01", "2026-08-31", (day) => (day < START ? 0 : 10))).noEstimate, "NO_SALES_BEFORE");
    assert.equal(impact(daily("__other__", "2026-07-01", "2026-08-31")).noEstimate, "NO_PARTNER_REPORT");
  });
});

describe("external media of a brand", { skip: process.env["DATABASE_URL"] ? false : "set DATABASE_URL to run database tests" }, () => {
  const ids: string[] = [];
  after(async () => {
    for (const id of ids) await deleteAccountForTests(id);
  });
  const ago = (count: number) => new Date(Date.now() + 5 * 3_600_000 - count * DAY).toISOString().slice(0, 10);
  const orderRows = Array.from({ length: 60 }, (_, index) => ({ orderCode: `P-${index}`, orderedAt: ago(index + 1), sku: "A", productName: "A", quantity: 1, amount: 1000 }));

  it("uses the partners' report only in a brand workspace without its own orders", async () => {
    const { user, workspaceId: shop } = await register(`partner-impact-${Date.now()}@example.kz`, "password-123");
    ids.push(user.id);
    const brand = await createWorkspace(user.id, "BRAND", "Бренд");
    const campaign = { name: "Медиа", channel: "Meta", startDate: ago(20), endDate: ago(11), budget: 1, objective: "x" };
    await createUserCampaign(brand, campaign);
    await createUserCampaign(shop, campaign);
    const empty = await userExternalMedia(brand, true);
    assert.deepEqual([empty.effectSource, empty.impacts[0]?.noEstimate], ["PARTNER_REPORT", "NO_PARTNER_REPORT"]);
    const store = await userExternalMedia(shop);
    assert.deepEqual([store.effectSource, store.impacts[0]?.noEstimate], ["OWN_ORDERS", "NO_ORDERS"]);

    const rows = daily("A", ago(60), ago(1), (day) => (day >= ago(20) && day <= ago(11) ? 15 : 10));
    await replacePartnerReport(brand, { fileName: "p.csv", rowsProcessed: rows.length, rows });
    const media = await userExternalMedia(brand, true);
    const found = media.impacts[0]!;
    assert.deepEqual([found.incremental, found.partnerOrders?.incremental, found.confidence], [null, 50, 80]);
    assert.equal(media.insight.bodyKey, "media.signal.bodyPartners");

    // Its own orders come first as soon as there are any.
    await importOrders(brand, orderRows, "KASPI_FILE", "orders.xlsx");
    const own = await userExternalMedia(brand, true);
    assert.equal(own.effectSource, "OWN_ORDERS");
    assert.equal(own.impacts[0]?.incremental, 0);
    assert.equal("partnerOrders" in own.impacts[0]!, false);
  });
});
