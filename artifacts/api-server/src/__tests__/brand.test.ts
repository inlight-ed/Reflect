import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { register } from "../lib/auth";
import { createWorkspace } from "../lib/workspaces";
import { BrandCardError, MAX_BRAND_CARDS, addBrandCard, brandSignalCache, brandSignals, demoBrandSignals, importBrandPrices, listBrandCards, removeBrandCard, signalFromSellers } from "../lib/brand";
import type { RedstatConnector } from "../lib/redstat";
import { deleteAccountForTests } from "./helpers";

const skip = process.env["DATABASE_URL"] ? false : "set DATABASE_URL to run database tests";

describe("a card's verdict from its sellers", () => {
  it("counts offers 5% or more under the median as undercutting", () => {
    const signal = signalFromSellers("11700213", [{ price: 10000 }, { price: 10200 }, { price: 9400 }, { price: 9600 }, { price: 12000 }], "2026-12-21T00:00:00.000Z");
    assert.equal(signal.status, "UNDERCUT");
    assert.equal(signal.undercutting, 1);
    assert.equal(signal.median, 10000);
    assert.equal(signal.min, 9400);
  });

  it("compares with the RRP when the brand set one", () => {
    const sellers = [{ price: 10000 }, { price: 10000 }, { price: 10000 }];
    assert.equal(signalFromSellers("1", sellers, "t").status, "OK", "everyone at the median");
    const signal = signalFromSellers("1", sellers, "t", undefined, 11000);
    assert.equal(signal.status, "UNDERCUT");
    assert.equal(signal.reference, "RRP");
    assert.equal(signal.undercutting, 3);
  });

  it("is OK when everyone holds the price and NO_SELLERS when nobody has one", () => {
    assert.equal(signalFromSellers("1", [{ price: 1000 }, { price: 990 }], "t").status, "OK");
    assert.equal(signalFromSellers("1", [{ price: null }], "t").status, "NO_SELLERS");
  });

  it("the brand demo compares its seven sellers with its RRP", () => {
    const demo = demoBrandSignals();
    assert.equal(demo.mode, "DEMO");
    assert.equal(demo.cards[0].status, "UNDERCUT");
    assert.equal(demo.cards[0].reference, "RRP");
    assert.equal(demo.cards[0].rrp, 6990);
    assert.equal(demo.cards[0].undercutting, 4);
  });
});

describe("brand cards and signals", { skip }, () => {
  const ids: string[] = [];
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  after(async () => {
    for (const id of ids) await deleteAccountForTests(id);
  });
  const brand = async (tag: string) => {
    const created = await register(`brand-${tag}-${stamp}@example.kz`, "password-123");
    ids.push(created.user.id);
    return createWorkspace(created.user.id, "BRAND", `Бренд ${tag}`);
  };

  it("keeps the list per workspace, renames on a second add and removes a card", async () => {
    const one = await brand("list");
    const other = await brand("other");
    await addBrandCard(one, "11700213", { name: "Revitalift" });
    await addBrandCard(one, " 22200001 ");
    await addBrandCard(one, "11700213", { name: "Revitalift 50 мл" });
    assert.deepEqual((await listBrandCards(one)).map((card) => [card.kaspiSku, card.name]), [["11700213", "Revitalift 50 мл"], ["22200001", undefined]]);
    assert.deepEqual(await listBrandCards(other), []);
    await removeBrandCard(one, "22200001");
    assert.deepEqual((await listBrandCards(one)).map((card) => card.kaspiSku), ["11700213"]);
  });

  it("refuses a code that is not a Kaspi card and a card over the limit", async () => {
    const id = await brand("limit");
    await assert.rejects(addBrandCard(id, "abc"), (error) => error instanceof BrandCardError && error.code === "INVALID_KASPI_SKU");
    for (let i = 0; i < MAX_BRAND_CARDS; i += 1) await addBrandCard(id, String(10_000_000 + i));
    await assert.rejects(addBrandCard(id, "99999999"), (error) => error instanceof BrandCardError && error.code === "TOO_MANY");
    await addBrandCard(id, "10000000", { name: "renaming still works at the limit" });
  });

  it("asks RedStat for at most three cards a visit and answers repeats from memory", async () => {
    brandSignalCache.clear();
    const id = await brand("signals");
    for (const sku of ["30000001", "30000002", "30000003", "30000004"]) await addBrandCard(id, sku);
    const asked: string[] = [];
    const connector = {
      async getCompetitorData({ kaspiSku }: { kaspiSku?: string }) {
        asked.push(kaspiSku!);
        const sellers = kaspiSku === "30000001" ? [{ name: "A", price: 1000 }, { name: "B", price: 900 }, { name: "C", price: 1000 }] : [{ name: "A", price: 1000 }, { name: "B", price: 1000 }];
        return { source: "REDSTAT", status: "READY", checkedAt: "now", data: { sellers, alternatives: [] } };
      },
    } as unknown as RedstatConnector;
    const now = Date.now();
    const first = await brandSignals(id, connector, now);
    assert.equal(asked.length, 3);
    assert.equal(first.unchecked, 1);
    assert.equal(first.cards.find((card) => card.kaspiSku === "30000001")?.status, "UNDERCUT");
    const second = await brandSignals(id, connector, now + 60_000);
    assert.deepEqual(asked.slice(3), ["30000004"], "only the card left out last time is asked");
    assert.equal(second.cards.length, 4);
    assert.equal(second.unchecked, 0);
  });

  it("sets RRPs from a price list, adds new codes within the limit and keeps names", async () => {
    const id = await brand("prices");
    await addBrandCard(id, "50000001", { name: "Elseve" });
    const result = await importBrandPrices(id, [{ kaspiSku: "50000001", rrp: 3490 }, { kaspiSku: "50000002", rrp: 5990, name: "Revitalift" }, { kaspiSku: "50000002", rrp: 6190 }]);
    assert.deepEqual(result, { updated: 1, added: 1, skipped: 0 });
    assert.deepEqual((await listBrandCards(id)).map((card) => [card.kaspiSku, card.name, card.rrp]), [["50000001", "Elseve", 3490], ["50000002", "Revitalift", 6190]]);
    await addBrandCard(id, "50000001", { rrp: null });
    assert.equal((await listBrandCards(id))[0].rrp, undefined, "the RRP can be cleared");
    await assert.rejects(importBrandPrices(id, [{ kaspiSku: "50000003", rrp: -1 }]), (error) => error instanceof BrandCardError && error.code === "INVALID_RRP");
  });

  it("a new RRP changes the verdict at once, without asking RedStat again", async () => {
    brandSignalCache.clear();
    const id = await brand("rrp-cache");
    await addBrandCard(id, "60000001");
    let asked = 0;
    const connector = { async getCompetitorData() { asked += 1; return { source: "REDSTAT", status: "READY", checkedAt: "now", data: { sellers: [{ name: "A", price: 1000 }, { name: "B", price: 1000 }], alternatives: [] } }; } } as unknown as RedstatConnector;
    assert.equal((await brandSignals(id, connector)).cards[0].status, "OK");
    await addBrandCard(id, "60000001", { rrp: 1200 });
    const after = await brandSignals(id, connector);
    assert.equal(after.cards[0].status, "UNDERCUT");
    assert.equal(asked, 1);
  });

  it("asks nothing without RedStat and says so", async () => {
    brandSignalCache.clear();
    const id = await brand("offline");
    await addBrandCard(id, "40000001");
    const result = await brandSignals(id, null);
    assert.equal(result.connected, false);
    assert.equal(result.cards[0].status, "UNAVAILABLE");
  });
});
