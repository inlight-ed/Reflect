/**
 * Ad spend that belongs to no product (no SKU, or a SKU that is neither sold nor in the catalog) is
 * still money spent: it must show on the ads page and lower the profit, without landing on a product.
 * The page part needs a database (DATABASE_URL); skipped otherwise.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { attentionItems } from "../lib/attention";
import { askAssistant } from "../lib/assistant";
import { register } from "../lib/auth";
import { recommendations, overviewMetrics, skuStats, unattributedAdSpend, type AdLine, type CatalogItem, type OrderLine } from "../lib/analytics";
import { importAds, importOrders, importProducts } from "../lib/user-data";
import { advertisingSummary, userAdvertising, userDashboard, userProducts } from "../lib/workspace";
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

    const answer = await askAssistant("Какой ROAS у рекламы?", "ru", workspaceId);
    assert.match(answer.answer, /1\s000 ₸ не привязан к товарам/);
  });
});

describe("profit and advertising decisions", () => {
  const ad = (sku: string, spend: number): AdLine => ({ sku, spend, day: "2026-08-20", channel: "" });
  it("counts every expense once regardless of stock or missing cost", () => {
    const ads = [ad("A", 500), ad("B", 1000), ad("", 200)];
    for (const stock of [0, 1]) {
      const stats = skuStats([line], [item, { ...item, sku: "B", stock }], ads, NOW, 30, "previous");
      const extra = unattributedAdSpend(ads, stats, NOW, 30, "previous");
      const profit = overviewMetrics([line], stats, NOW, 30, "previous", extra).find(m => m.label === "metric.netProfit");
      assert.equal(profit?.amount, 3300);
      // B was advertised and sold nothing: a loss, whatever its stock.
      assert.equal(extra, 200);
      assert.equal(advertisingSummary(stats, extra).signal.title, "ads.signal.losing");
    }
  });

  for (const [name, extra] of [["with a cost", {}], ["without a cost or stock", { costPrice: null, stock: null }]] as const) {
    it(`ads without a single sale are a loss, ${name}`, () => {
      const stats = skuStats([line], [item, { ...item, sku: "B", name: "B", ...extra }], [ad("B", 50_000)], NOW, 30, "previous");
      const b = stats.find((s) => s.sku === "B");
      assert.deepEqual([b?.adVerdict, b?.netProfit], ["loss", -50_000]);
      const action = recommendations(stats, NOW).find((a) => a.sku === "B");
      assert.deepEqual([action?.type, action?.reasonKey, action?.impactAmount], ["OPTIMIZE", "action.ads.noSales", 50_000]);
      const items = attentionItems(stats, [], { revenue: 10_000, previousRevenue: 0 }).filter((a) => a.sku === "B");
      assert.deepEqual(items.map((a) => [a.type, a.severity, a.impactAmount]), [["ADS_NO_SALES", "HIGH", 50_000]]);
    });
  }

  it("names the spend tied to no product instead of counting zero products without an estimate", () => {
    const stats = skuStats([line], [item], [ad("A", 500)], NOW, 30, "previous");
    const { signal } = advertisingSummary(stats, 200);
    assert.deepEqual([signal.title, signal.body], ["ads.signal.partial", "ads.signal.unattributedBody"]);
  });

  it("does not warn about a loss under 1 ₸", () => {
    const stats = skuStats([line], [item], [ad("A", 5000.01)], NOW, 30, "previous");
    assert.equal(stats[0]?.adVerdict, "even");
    assert.deepEqual(attentionItems(stats, [], { revenue: 10_000, previousRevenue: 0 }), []);
  });

  for (const [costPrice, spend, verdict] of [
    [4000, 4999, "ok"], [4000, 5000, "even"], [4000, 5001, "loss"],
    [9000, 1000, "loss"], [10000, 1000, "loss"], [null, 1000, "unknown"],
  ] as const) {
    it(`agrees across views for cost ${costPrice}, spend ${spend}`, () => {
      const stats = skuStats([line], [{ ...item, costPrice }], [ad("A", spend)], NOW, 30, "previous");
      const summary = advertisingSummary(stats, 0);
      assert.equal(summary.skuAds[0]?.verdict, verdict);
      const loss = verdict === "loss";
      assert.equal(summary.signal.title, loss ? "ads.signal.losing" : verdict === "unknown" ? "ads.signal.incomplete" : "ads.signal.ok");
      // One action per SKU. Fixing a nonpositive margin outranks reducing ad spend here.
      const actions = recommendations(stats, NOW);
      if (loss) assert.equal(actions[0]?.type, costPrice === 4000 ? "OPTIMIZE" : "FIX");
      else assert.ok(!actions.some(a => a.type === "OPTIMIZE"));
      assert.equal(attentionItems(stats, [], { revenue: 10000, previousRevenue: 0 }).some(a => a.type === "ADS_LOSING"), loss);
    });
  }
});
