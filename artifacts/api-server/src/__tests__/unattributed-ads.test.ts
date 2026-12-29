/**
 * Ad spend that belongs to no product (no SKU, or a SKU that is neither sold nor in the catalog) is
 * still money spent: it must show on the ads page and lower the profit, without landing on a product.
 * The page part needs a database (DATABASE_URL); skipped otherwise.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { register } from "../lib/auth";
import { overviewMetrics, skuStats, unattributedAdSpend, type AdLine, type CatalogItem, type OrderLine } from "../lib/analytics";
import { importAds, importOrders, importProducts } from "../lib/user-data";
import { userAdvertising, userDashboard, userProducts } from "../lib/workspace";
import { deleteAccountForTests } from "./helpers";

const NOW = new Date("2026-08-31T18:00:00.000Z");
const line: OrderLine = { orderCode: "1", orderedAt: new Date("2026-08-20T07:00:00.000Z"), sku: "A", productName: null, quantity: 1, amount: 10_000, status: "SOLD" };
const item: CatalogItem = { sku: "A", name: "A", category: null, kaspiCode: null, costPrice: 4_000, stock: 5, leadTimeDays: null, commissionPct: 10, stockUpdatedAt: null, logisticsCost: 0, otherCost: 0 };

describe("unattributedAdSpend", () => {
  const ads: AdLine[] = [
    { day: "2026-08-20", sku: "A", channel: "", spend: 500 },
    { day: "2026-08-20", sku: "", channel: "", spend: 1_000 },
    { day: "2026-08-21", sku: "NOT-IN-CATALOG", channel: "", spend: 200 },
    { day: "2026-06-01", sku: "", channel: "", spend: 9_999 },
  ];
  const stats = skuStats([line], [item], ads, NOW, 30, "previous");

  it("sums spend in the period that no product carries", () => {
    assert.equal(unattributedAdSpend(ads, stats, NOW, 30, "previous"), 1_200);
    assert.equal(stats[0]!.adSpend, 500);
  });

  it("takes it out of the overview's profit only", () => {
    const profit = overviewMetrics([line], stats, NOW, 30, "previous", 1_200).find((m) => m.label === "metric.netProfit");
    assert.equal(profit?.amount, 5_000 - 500 - 1_200);
    assert.equal(stats[0]!.netProfit, 4_500);
  });
});

const skip = process.env["DATABASE_URL"] ? false : "set DATABASE_URL to run database tests";
describe("ads without a SKU on the pages", { skip }, () => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
  let userId = "";
  let workspaceId = "";
  before(async () => {
    const account = await register(`ads-${stamp}@example.kz`, "password-123");
    userId = account.user.id;
    workspaceId = account.workspaceId;
    await importProducts(workspaceId, [{ sku: "A", costPrice: 4_000, commissionPct: 10, logisticsCost: 0, stock: 5 }], "FILE", null);
    await importOrders(workspaceId, [{ orderCode: "1", orderedAt: day(1), sku: "A", quantity: 1, amount: 10_000 }], "FILE", null);
  });
  after(async () => { await deleteAccountForTests(userId); });

  it("shows the spend and lowers the profit, then keeps product ROAS per SKU", async () => {
    const result = await importAds(workspaceId, [{ day: day(2), spend: 700 }, { day: day(2), spend: 300 }], "FILE", null);
    assert.deepEqual(result, { accepted: 2, skipped: 0 });
    const only = await userAdvertising(workspaceId, 30, "previous");
    assert.equal(only.mode, "USER");
    assert.equal(only.unattributedSpend, 1_000);
    assert.deepEqual(only.skuAds, []);
    assert.equal(only.primaryMetrics.find((m) => m.label === "metric.adSpend")?.amount, 1_000);
    // No product is advertised, so there is no revenue to divide: no "ROAS 0" that reads as wasted money.
    assert.equal(only.primaryMetrics.some((m) => m.label === "ROAS"), false);
    assert.equal(only.signal.titleKey, "ads.signal.unattributed");

    await importAds(workspaceId, [{ day: day(2), sku: "A", spend: 500 }], "FILE", null);
    const both = await userAdvertising(workspaceId, 30, "previous");
    assert.equal(both.primaryMetrics.find((m) => m.label === "metric.adSpend")?.amount, 1_500);
    assert.equal(both.primaryMetrics.find((m) => m.label === "ROAS")?.amount, 20, "10 000 of revenue on 500 of its own ads");
    assert.equal(both.skuAds[0]?.roas, 20);

    const profit = (await userDashboard(workspaceId, 30, "previous")).metrics.find((m) => m.label === "metric.netProfit");
    assert.equal(profit?.amount, 10_000 * 0.9 - 4_000 - 500 - 1_000);
    assert.equal((await userProducts(workspaceId, 30, "previous")).products[0]?.netProfit, 4_500);
  });
});
