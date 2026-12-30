/**
 * Needs a database (DATABASE_URL); skipped otherwise. Pages load only the order lines of the periods they
 * show. Every figure must be the same as with all lines loaded, which is how they were first computed.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { beforeAfter, campaignImpact, dataCoverage, hasComparison, overviewMetrics, recommendations, revenueSeries, skuStats, unattributedAdSpend, type Compare, type Period } from "../lib/analytics";
import { register } from "../lib/auth";
import { createCardEvent, userCardAnalysis } from "../lib/cards";
import { dataIssues } from "../lib/data-quality";
import { database } from "../lib/database";
import { saveIntegration, updateIntegrationStatus } from "../lib/integrations/store";
import { importAds, importOrders, importProducts, loadUserData } from "../lib/user-data";
import { createFeedback, createUserCampaign, dataAsOf, listUserFeedback, loadPeriod, reachedAt, userAdvertising, userAttention, userDashboard, userExternalMedia, userProducts } from "../lib/workspace";
import { deleteAccountForTests } from "./helpers";

const skip = process.env["DATABASE_URL"] ? false : "set DATABASE_URL to run database tests";
const DAY = 86_400_000;
const PERIODS: Period[] = [7, 30, 90];
const COMPARES: Compare[] = ["previous", "year"];
const STATUSES = ["продан", "продан", "продан", "продан", "новый", "отменен", "возврат"];

/** Repeatable numbers in [0, 1). */
function random(seed: number) {
  let state = seed;
  return () => (state = (state * 16_807) % 2_147_483_647) / 2_147_483_647;
}

// `lag`: days since the last order; `synced`: the Kaspi API has confirmed the days after it.
const SHOPS = [
  { name: "a few days", history: 5 },
  { name: "part of the earlier period", history: 45 },
  { name: "the whole earlier period", history: 200 },
  { name: "more than a year", history: 500 },
  { name: "older than what is kept", history: 640 },
  { name: "dates without a time", history: 200, dateOnly: true },
  { name: "an old export", history: 200, lag: 25 },
  { name: "a quiet synced shop", history: 200, lag: 40, synced: true },
  { name: "no catalog", history: 100, noCatalog: true },
];

describe("figures from the loaded windows equal figures from every order", { skip }, () => {
  const ids: string[] = [];
  after(async () => { for (const id of ids) await deleteAccountForTests(id); });

  for (const [index, shop] of SHOPS.entries()) {
    describe(shop.name, () => {
      let workspaceId = "";
      let full: Awaited<ReturnType<typeof loadUserData>>;
      let asOf: Date;

      before(async () => {
        const account = await register(`windows-${Date.now()}-${index}-${Math.floor(Math.random() * 1000)}@example.kz`, "windows-password-1");
        ids.push(account.user.id);
        workspaceId = account.workspaceId;

        const next = random(index + 11);
        const lag = shop.lag ?? 0;
        const orders = Array.from({ length: 900 }, () => {
          const n = Math.floor(next() * 12);
          // Some products start late, some stop early; one is renamed, some lines have no name.
          const oldest = n < 4 ? shop.history : (shop.history * n) / 12;
          const newest = n === 11 ? oldest / 2 : 0;
          const ago = lag + newest + next() * (oldest - newest);
          const at = new Date(Date.now() - ago * DAY).toISOString();
          return {
            orderCode: `O${Math.floor(next() * 500)}`, sku: `S${n}`, quantity: 1 + Math.floor(next() * 3), amount: 900 + Math.floor(next() * 9_000), status: STATUSES[Math.floor(next() * STATUSES.length)],
            orderedAt: shop.dateOnly ? at.slice(0, 10) : at,
            productName: n % 4 === 0 && next() < 0.5 ? null : n === 5 && Date.parse(at.slice(0, 10)) > Date.now() - (lag + 40) * DAY ? "Новое имя" : `Товар ${n}`,
          };
        });
        await importOrders(workspaceId, orders, "FILE", null);
        if (!shop.noCatalog) {
          await importProducts(workspaceId, [
            ...[0, 1, 2, 3, 5, 6, 8, 11].map((n) => ({ sku: `S${n}`, name: n % 2 ? `Каталог ${n}` : null, costPrice: n % 3 ? 700 : null, stock: n % 5 ? 10 * n : null, commissionPct: n % 2 ? 11 : null, logisticsCost: n % 3 ? 50 : null })),
            { sku: "NEVER-SOLD", name: "Не продавался", stock: 7, costPrice: 10 },
          ], "FILE", null);
        }
        const day = (ago: number) => new Date(Date.now() - ago * DAY).toISOString().slice(0, 10);
        await importAds(workspaceId, Array.from({ length: 120 }, (_, i) => ({ day: day(i), sku: ["S1", "", "S3", "GHOST"][i % 4], spend: 100 + i })), "FILE", null);
        if (shop.synced) {
          await saveIntegration(workspaceId, "KASPI_API", { url: null, secret: null, status: "CONNECTED", detail: null });
          await updateIntegrationStatus(workspaceId, "KASPI_API", "CONNECTED", null, { meta: { completeThrough: new Date(Date.now() - DAY / 24).toISOString() } });
        }
        for (const [from, to] of [[3, -4], [22, 12], [18, 9], [70, 40], [shop.history + 5, shop.history - 2], [-2, -9]] as const) {
          await createUserCampaign(workspaceId, { name: `${from}`, channel: "TV", startDate: day(from), endDate: day(to), budget: 1, objective: "x" });
        }
        // The rows come back in no given order, so "first name" and ties need one to be compared.
        full = await loadUserData(workspaceId);
        full.lines.sort((a, b) => a.orderedAt.getTime() - b.orderedAt.getTime() || (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0));
        asOf = await dataAsOf(workspaceId, full);
      });

      /** The clock runs between two reads: a date-only day in progress ends "now". */
      const sameMoment = (a: Date, b: Date) => assert.ok(Math.abs(a.getTime() - b.getTime()) < 60_000, `${a.toISOString()} and ${b.toISOString()}`);

      it("reaches the same moment", async () => sameMoment(await reachedAt(workspaceId), asOf));

      for (const period of PERIODS) for (const compare of COMPARES) {
        it(`${period} days, ${compare}`, async () => {
          const { data, now } = await loadPeriod(workspaceId, period, compare);
          sameMoment(now, asOf);
          const figures = ({ lines, catalog, ads }: typeof full) => {
            const stats = skuStats(lines, catalog, ads, now, period, compare);
            return {
              stats,
              comparable: hasComparison(lines, now, period, compare),
              actions: recommendations(stats, now),
              metrics: overviewMetrics(lines, stats, now, period, compare, unattributedAdSpend(ads, stats, now, period, compare)),
              series: revenueSeries(lines, now, period, compare),
              coverage: dataCoverage(stats, lines),
              issues: dataIssues(stats, catalog, lines, asOf),
            };
          };
          const expected = figures(full);
          assert.ok(expected.stats.length);
          assert.deepEqual(figures(data), expected);

          const [dashboard, products, attention, advertising] = await Promise.all([userDashboard, userProducts, userAttention, userAdvertising].map((page) => page(workspaceId, period, compare))) as [Awaited<ReturnType<typeof userDashboard>>, Awaited<ReturnType<typeof userProducts>>, Awaited<ReturnType<typeof userAttention>>, Awaited<ReturnType<typeof userAdvertising>>];
          assert.deepEqual(dashboard.metrics, expected.metrics);
          assert.deepEqual(dashboard.series, expected.series);
          assert.deepEqual(dashboard.actions.map((action) => action.key), expected.actions.map((action) => action.key));
          assert.equal(dashboard.assumptions.lastOrderAt, expected.coverage.lastOrderAt);
          assert.deepEqual(products.products.map((item) => [item.sku, item.name, item.revenue, item.trendPct, item.netProfit]), expected.stats.map((item) => [item.sku, item.name, item.revenue, item.trendPct, item.netProfit]));
          assert.equal(attention.comparisonAvailable, expected.comparable);
          assert.deepEqual(advertising.skuAds.map((item) => [item.sku, item.revenue]), expected.stats.filter((item) => item.adSpend > 0).sort((a, b) => b.adSpend - a.adSpend).map((item) => [item.sku, item.revenue]));
        });
      }

      it("campaigns, verdicts and card changes", async () => {
        const media = await userExternalMedia(workspaceId);
        assert.ok(media.impacts.length >= 5);
        for (const { campaignId, ...impact } of media.impacts) {
          const { startDate, endDate } = media.campaigns.find((campaign) => campaign.id === campaignId)!;
          const overlapping = media.campaigns.some((other) => other.id !== campaignId && other.startDate <= endDate && other.endDate >= startDate);
          assert.deepEqual(impact, campaignImpact(full.lines, new Date(`${startDate}T00:00:00+05:00`), new Date(`${endDate}T23:59:59+05:00`), asOf, overlapping));
        }

        // Half days keep the seconds between two reads from moving an event over a whole-day limit.
        const { db, feedbackTable } = await database();
        const given = await createFeedback(workspaceId, { actionKey: "SCALE:S1", actionType: "SCALE", sku: "S1", object: "S1", verdict: "WORKED" });
        assert.equal(given.beforePerDay, beforeAfter(full.lines, new Date(given.createdAt), await dataAsOf(workspaceId, full, new Date(given.createdAt)), "S1").beforePerDay);
        await db.insert(feedbackTable).values([2.5, 13.5, 30.5, 60.5, 190.5].map((ago) => ({ id: `${workspaceId}-${ago}`, workspaceId, actionKey: "FIX:S2", actionType: "FIX", sku: ago === 30.5 ? null : "S2", object: "S2", verdict: "WORKED", createdAt: new Date(Date.now() - ago * DAY) })));
        const verdicts = await listUserFeedback(workspaceId);
        assert.equal(verdicts.length, 6);
        for (const row of verdicts.filter((item) => item.id !== given.id)) {
          const { beforePerDay, afterPerDay, changePct, daysAfter } = row;
          assert.deepEqual({ beforePerDay, afterPerDay, changePct, daysAfter }, beforeAfter(full.lines, new Date(row.createdAt), asOf, row.sku ?? undefined));
        }

        for (const ago of [1.5, 16.5, 50.5, 180.5]) await createCardEvent(workspaceId, { sku: "S3", kind: "PHOTO", happenedAt: new Date(Date.now() - ago * DAY).toISOString() });
        const card = await userCardAnalysis(workspaceId, "S3");
        // Without sales in the shown periods and without stock the card is not offered at all.
        for (const event of card.events) {
          const { beforePerDay, afterPerDay, changePct, daysAfter } = event;
          assert.deepEqual({ beforePerDay, afterPerDay, changePct, daysAfter }, beforeAfter(full.lines, new Date(event.happenedAt), asOf, "S3"));
        }
        if (!shop.noCatalog) assert.equal(card.events.length, 4);
      });
    });
  }
});
