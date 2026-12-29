/**
 * Needs a database (DATABASE_URL); skipped otherwise. Runs whole Kaspi syncs against a local stand-in
 * that keeps orders like a shop does: they are created, change status later, and come in pages.
 */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, describe, it } from "node:test";
import { and, eq } from "drizzle-orm";
import { register } from "../lib/auth";
import { database } from "../lib/database";
import * as service from "../lib/integrations/service";
import { getIntegration, saveIntegration, updateIntegrationStatus } from "../lib/integrations/store";
import { importOrders, loadUserData } from "../lib/user-data";
import { dataAsOf } from "../lib/workspace";
import { deleteAccountForTests } from "./helpers";

const skip = process.env["DATABASE_URL"] ? false : "set DATABASE_URL to run database tests";
const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const DAY = 86_400_000;
type ShopOrder = { id: string; created: number; state: string; status: string };

let server: Server;
let shop: ShopOrder[] = [];
let entryCalls: string[] = [];
let listCalls = 0;
let failEntriesAfter = Infinity;

const sold = (id: string, daysAgo: number): ShopOrder => ({ id, created: Date.now() - daysAgo * DAY, state: "ARCHIVE", status: "COMPLETED" });
const open = (id: string, daysAgo: number): ShopOrder => ({ ...sold(id, daysAgo), state: "KASPI_DELIVERY", status: "ACCEPTED_BY_MERCHANT" });

describe("Kaspi sync", { skip }, () => {
  const ids: string[] = [];
  before(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/vnd.api+json" }); res.end(JSON.stringify(body)); };
      const entries = url.pathname.match(/\/orders\/([^/]+)\/entries$/);
      if (entries) {
        entryCalls.push(entries[1]!);
        if (entryCalls.length > failEntriesAfter) return send(400, {});
        return send(200, { data: [{ id: `e-${entries[1]}`, type: "orderentries", attributes: { quantity: 1, totalPrice: 1000, offer: { code: "SKU-1", name: "Крем" } } }] });
      }
      listCalls += 1;
      const q = (name: string) => url.searchParams.get(name);
      const [from, to, page, size] = [Number(q("filter[orders][creationDate][$ge]")), Number(q("filter[orders][creationDate][$le]")), Number(q("page[number]")), Number(q("page[size]"))];
      const found = shop.filter((o) => o.state === q("filter[orders][state]") && o.created >= from && o.created <= to).sort((a, b) => b.created - a.created);
      return send(200, { data: found.slice(page * size, (page + 1) * size).map((o) => ({ id: o.id, type: "orders", attributes: { code: `K${o.id}`, creationDate: o.created, state: o.state, status: o.status } })), meta: { pageCount: Math.ceil(found.length / size), totalCount: found.length } });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    process.env["KASPI_API_BASE"] = `http://127.0.0.1:${(server.address() as AddressInfo).port}/shop/api/v2`;
    process.env["KASPI_RETRY_DELAY_MS"] = "1";
  });
  beforeEach(() => { shop = []; entryCalls = []; listCalls = 0; failEntriesAfter = Infinity; });
  after(async () => {
    for (const id of ids) await deleteAccountForTests(id);
    for (const name of ["KASPI_API_BASE", "KASPI_RETRY_DELAY_MS", "KASPI_ORDERS_PER_RUN"]) delete process.env[name];
    server.closeAllConnections();
    server.close();
  });

  async function seller() {
    const { user, workspaceId } = await register(`kaspi-${ids.length}-${stamp}@example.kz`, "password-123");
    ids.push(user.id);
    await saveIntegration(workspaceId, "KASPI_API", { secret: `token-${workspaceId}`, status: "CONNECTED" });
    return workspaceId;
  }
  /** Waits for the sync and for the parts it starts by itself. */
  async function sync(workspaceId: string) {
    let view = await service.syncConnection(workspaceId, "KASPI_API");
    for (let i = 0; i < 600; i += 1) {
      const { db, syncRunsTable } = await database();
      const running = await db.select().from(syncRunsTable).where(and(eq(syncRunsTable.workspaceId, workspaceId), eq(syncRunsTable.status, "RUNNING")));
      if (!running.length && view.status !== "SYNCING") {
        await new Promise((resolve) => setTimeout(resolve, 60));
        view = (await service.connectionViews(workspaceId)).find((item) => item.kind === "KASPI_API")!;
        if (view.status !== "SYNCING") return view;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
      view = (await service.connectionViews(workspaceId)).find((item) => item.kind === "KASPI_API")!;
    }
    throw new Error("the sync did not finish");
  }
  const stored = async (workspaceId: string) => {
    const { db, ordersTable } = await database();
    return db.select().from(ordersTable).where(eq(ordersTable.workspaceId, workspaceId));
  };
  const statusOf = async (workspaceId: string, id: string) => (await stored(workspaceId)).filter((row) => row.orderCode === `K${id}`).map((row) => row.status);

  it("follows orders that are cancelled or returned weeks later, without reading their lines again", async () => {
    const workspaceId = await seller();
    shop = [open("late-cancel", 10), open("old-open", 45), sold("late-return", 20), sold("still-sold", 21), open("fresh", 1)];
    await sync(workspaceId);
    assert.equal(entryCalls.length, 5);
    assert.deepEqual(await statusOf(workspaceId, "late-cancel"), ["PENDING"]);

    Object.assign(shop[0]!, { state: "ARCHIVE", status: "CANCELLED" });
    Object.assign(shop[1]!, { state: "ARCHIVE", status: "COMPLETED" });
    Object.assign(shop[2]!, { status: "RETURNED" });
    shop.push(sold("new", 0.01));
    entryCalls = [];
    await sync(workspaceId);
    assert.deepEqual(await statusOf(workspaceId, "late-cancel"), ["CANCELLED"]);
    assert.deepEqual(await statusOf(workspaceId, "old-open"), ["SOLD"]);
    assert.deepEqual(await statusOf(workspaceId, "late-return"), ["RETURNED"]);
    assert.deepEqual(await statusOf(workspaceId, "still-sold"), ["SOLD"]);
    assert.deepEqual(entryCalls, ["new"], "only a new order costs an entries request");
  });

  it("reads only 30 days back when every order is final", async () => {
    const workspaceId = await seller();
    shop = [sold("a", 50), sold("b", 5)];
    await sync(workspaceId);
    listCalls = 0;
    await sync(workspaceId);
    // 30 days are three 14-day windows of six states.
    assert.equal(listCalls, 18);
  });

  it("updates an order that came from a file when Kaspi says it was cancelled", async () => {
    const workspaceId = await seller();
    const cancelled = { ...sold("from-file", 5), status: "CANCELLED" };
    await importOrders(workspaceId, [{ orderCode: "Kfrom-file", orderedAt: new Date(cancelled.created).toISOString(), sku: "FILE-SKU", quantity: 1, amount: 1000, status: "Выдан" }], "FILE", null);
    shop = [cancelled];
    await sync(workspaceId);
    assert.deepEqual(new Set(await statusOf(workspaceId, "from-file")), new Set(["CANCELLED"]));
  });

  it("loads a big shop to the end in parts, newest first, and reports it complete only then", async () => {
    process.env["KASPI_ORDERS_PER_RUN"] = "250";
    const workspaceId = await seller();
    shop = Array.from({ length: 600 }, (_, i) => sold(String(i), 0.05 + i * 0.0995));
    const view = await sync(workspaceId);
    const rows = await stored(workspaceId);
    assert.equal(rows.length, 600);
    assert.equal(entryCalls.length, 600, "no order is read twice across the parts");
    assert.equal(view.detail, "connector.sync.done");
    const { db, syncRunsTable, importsTable } = await database();
    const runs = await db.select().from(syncRunsTable).where(eq(syncRunsTable.workspaceId, workspaceId));
    assert.deepEqual(runs.sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime()).map((run) => [run.detail, run.rows]), [["connector.sync.truncated", 250], ["connector.sync.truncated", 250], ["connector.sync.done", 100]]);
    assert.equal((await db.select().from(importsTable).where(eq(importsTable.workspaceId, workspaceId))).length, 3, "one history line per run, not per batch");
    assert.equal(typeof (await getIntegration(workspaceId, "KASPI_API"))?.meta?.completeThrough, "string");
    delete process.env["KASPI_ORDERS_PER_RUN"];
  });

  it("keeps what was read before a failure, without a gap, and goes on from there", async () => {
    const workspaceId = await seller();
    shop = Array.from({ length: 700 }, (_, i) => sold(String(i), 0.05 + i * 0.08));
    failEntriesAfter = 450;
    assert.equal((await sync(workspaceId)).status, "ERROR");
    const partial = await stored(workspaceId);
    assert.ok(partial.length >= 300 && partial.length < 700, `${partial.length} orders were stored`);
    const oldest = Math.min(...partial.map((row) => row.orderedAt.getTime()));
    assert.equal(shop.filter((o) => o.created >= oldest).length, partial.length, "everything newer than the oldest stored order is there");
    assert.equal((await getIntegration(workspaceId, "KASPI_API"))?.meta?.completeThrough, undefined);

    failEntriesAfter = Infinity;
    entryCalls = [];
    await sync(workspaceId);
    assert.equal((await stored(workspaceId)).length, 700);
    assert.equal(entryCalls.length, 700 - partial.length);
  });

  it("after a long break loads the missed orders oldest first, so the data date never jumps over a hole", async () => {
    process.env["KASPI_ORDERS_PER_RUN"] = "50";
    const workspaceId = await seller();
    shop = [sold("before", 25)];
    await updateIntegrationStatus(workspaceId, "KASPI_API", "CONNECTED", null, { meta: { completeThrough: new Date(Date.now() - 20 * DAY).toISOString() } });
    shop.push(...Array.from({ length: 80 }, (_, i) => sold(`gap-${i}`, 0.2 + i * 0.2)));
    failEntriesAfter = 51;
    await sync(workspaceId);
    const reached = await dataAsOf(workspaceId, await loadUserData(workspaceId));
    const rows = await stored(workspaceId);
    assert.ok(rows.length >= 50 && rows.length < 81);
    assert.equal(shop.filter((o) => o.created < reached.getTime()).length, rows.length, "every order up to the data date is stored");
    delete process.env["KASPI_ORDERS_PER_RUN"];
  });

  describe("automatic sync", () => {
    const lastRunAgo = async (workspaceId: string, hours: number) => {
      const { db, syncRunsTable } = await database();
      await db.insert(syncRunsTable).values({ id: `run-${workspaceId}`, workspaceId, kind: "KASPI_API", status: "DONE", startedAt: new Date(Date.now() - hours * 3_600_000), finishedAt: new Date() });
    };

    it("starts a sync for a connection last synced too long ago, and for no other", async () => {
      const [due, recent, rejected, never, down] = [await seller(), await seller(), await seller(), await seller(), await seller()];
      await lastRunAgo(due, 7);
      await lastRunAgo(recent, 5);
      await lastRunAgo(rejected, 100);
      await updateIntegrationStatus(rejected, "KASPI_API", "ERROR", "connector.kaspi.invalid_token");
      await lastRunAgo(down, 7);
      await updateIntegrationStatus(down, "KASPI_API", "ERROR", "connector.kaspi.unavailable");
      // Other tests share the database, so only this test's shops are looked at and started.
      const mine: string[] = [due, recent, rejected, never, down];
      const dueNow = async () => (await service.dueSyncs(6)).map((item) => item.workspaceId).filter((id) => mine.includes(id)).sort();
      assert.deepEqual(await dueNow(), [due, never, down].sort(), "a rejected token is not tried again until it is replaced");
      for (const id of [due, never, down]) await sync(id);
      assert.deepEqual(await dueNow(), [], "nothing is due right after a sync");
    });

    it("reads the period from SYNC_EVERY_HOURS: 6 by default, 0 turns it off", () => {
      assert.equal(service.syncEveryHours(undefined), 6);
      assert.equal(service.syncEveryHours(""), 6);
      assert.equal(service.syncEveryHours("abc"), 6);
      assert.equal(service.syncEveryHours("12"), 12);
      assert.equal(service.syncEveryHours("0"), 0);
    });
  });
});
