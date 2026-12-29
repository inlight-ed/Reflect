/**
 * Needs a database (DATABASE_URL); skipped otherwise. CI runs it against PostgreSQL.
 * Campaigns, recommendation outcomes and card changes are measured up to the day the data reaches, not up
 * to today: the days after an export are not days without sales.
 */
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { eq } from "drizzle-orm";
import { register } from "../lib/auth";
import { askAssistant } from "../lib/assistant";
import { createCardEvent, userCardAnalysis } from "../lib/cards";
import { database } from "../lib/database";
import { importOrders } from "../lib/user-data";
import { createFeedback, createUserCampaign, listUserFeedback, userAttention, userDashboard, userExternalMedia, userProducts } from "../lib/workspace";
import { deleteAccountForTests } from "./helpers";

const skip = process.env["DATABASE_URL"] ? false : "set DATABASE_URL to run database tests";
const DAY = 86_400_000;
const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
/** Calendar day in Almaty, `count` days ago. */
const ago = (count: number) => new Date(Date.now() + 5 * 3_600_000 - count * DAY).toISOString().slice(0, 10);

describe("figures end where the data ends", { skip }, () => {
  const ids: string[] = [];
  after(async () => {
    for (const id of ids) await deleteAccountForTests(id);
  });
  /** 10 000 ₸ a day from 60 days ago, 20 000 from day 20 on; the file ends 15 days ago. */
  async function seller() {
    const { user, workspaceId } = await register(`reach-${ids.length}-${stamp}@example.kz`, "password-123");
    ids.push(user.id);
    const rows = Array.from({ length: 46 }, (_, i) => 60 - i).map((days) => ({ orderCode: `R-${days}`, orderedAt: ago(days), sku: "A", productName: "Крем", quantity: 1, amount: days <= 20 ? 20_000 : 10_000 }));
    await importOrders(workspaceId, rows, "KASPI_FILE", "orders.xlsx");
    return workspaceId;
  }

  it("a campaign that outlives the file is measured over its covered days, and keeps today's status", async () => {
    const workspaceId = await seller();
    const running = await createUserCampaign(workspaceId, { name: "Идёт", channel: "Meta", startDate: ago(20), endDate: ago(-5), budget: 1, objective: "x" });
    const ended = await createUserCampaign(workspaceId, { name: "Прошла", channel: "Meta", startDate: ago(20), endDate: ago(9), budget: 1, objective: "x" });
    const media = await userExternalMedia(workspaceId);
    assert.equal(media.campaigns.find((item) => item.id === running.id)?.status, "ACTIVE");
    assert.equal(media.campaigns.find((item) => item.id === ended.id)?.status, "COMPLETE");
    const impact = media.impacts.find((item) => item.campaignId === ended.id)!;
    const during = impact.periods.find((item) => item.label === "DURING");
    assert.deepEqual([during?.growth, during?.days, during?.plannedDays, during?.partial], [100, 6, 12, true]);
    assert.equal(impact.incremental, 60_000);
    assert.equal(impact.periods.some((item) => item.label === "AFTER"), false);
  });

  it("a verdict and a card change given after the file ends have no after figure yet", async () => {
    const workspaceId = await seller();
    const { db, feedbackTable } = await database();
    const verdict = await createFeedback(workspaceId, { actionKey: "SCALE:A", actionType: "SCALE", sku: "A", object: "Крем", verdict: "WORKED" });
    assert.equal(verdict.afterPerDay, null);
    assert.equal(verdict.beforePerDay, null, "the 14 days before today are not in the file");
    // The same verdict given ten days ago: no day after it is known.
    await db.update(feedbackTable).set({ createdAt: new Date(Date.now() - 10 * DAY) }).where(eq(feedbackTable.workspaceId, workspaceId));
    const [row] = await listUserFeedback(workspaceId);
    assert.deepEqual([row?.afterPerDay, row?.changePct, row?.daysAfter], [null, null, 0]);
    await createCardEvent(workspaceId, { sku: "A", kind: "PHOTO", happenedAt: new Date(Date.now() - 10 * DAY).toISOString() });
    const card = await userCardAnalysis(workspaceId, "A");
    assert.deepEqual([card.events[0]?.afterPerDay, card.events[0]?.changePct], [null, null]);
  });

  it("a workspace without orders has no estimate and no confidence", async () => {
    const { user, workspaceId } = await register(`reach-${ids.length}-${stamp}@example.kz`, "password-123");
    ids.push(user.id);
    await createUserCampaign(workspaceId, { name: "Без продаж", channel: "Meta", startDate: ago(20), endDate: ago(9), budget: 1, objective: "x" });
    const media = await userExternalMedia(workspaceId);
    assert.deepEqual([media.impacts[0]?.noEstimate, media.impacts[0]?.incremental, media.impacts[0]?.confidence, media.insight.confidence], ["NO_ORDERS", null, null, null]);
  });

  it("without the whole earlier period no screen and no answer claims growth or a drop", async () => {
    const workspaceId = await seller(); // 46 days of orders: the earlier 30 days are only half there
    const dashboard = await userDashboard(workspaceId, 30, "previous");
    assert.equal(dashboard.comparisonAvailable, false);
    assert.equal(dashboard.summary.titleKey, "summary.title.noComparison");
    assert.equal(dashboard.metrics[0]?.changePct, null);
    const products = await userProducts(workspaceId, 30, "previous");
    assert.deepEqual([products.comparisonAvailable, products.products[0]?.trendPct, products.products[0]?.opportunity], [false, null, "WATCH"]);
    assert.equal((await userAttention(workspaceId, 30, "previous")).comparisonAvailable, false);
    const scale = await askAssistant("Какие товары масштабировать?", "ru", workspaceId);
    assert.match(scale.answer, /нет полных прошлых 30 дней/);
    // A week against the week before is fully covered.
    assert.equal((await userDashboard(workspaceId, 7, "previous")).comparisonAvailable, true);
  });
});
