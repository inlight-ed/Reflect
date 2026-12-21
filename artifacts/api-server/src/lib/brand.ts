import { and, asc, count, eq } from "drizzle-orm";
import { database } from "./database";
import type { RedstatConnector } from "./redstat";
import { DEMO_COMPETITOR_SKU, getDemoCompetitors } from "./demo-competitors";
import { demoProducts } from "./demo-products";

/**
 * A brand that sells through retail chains and resellers watches its own Kaspi cards: who sells
 * each one and at what price. The list of cards is stored per workspace; seller prices are read
 * from RedStat when asked.
 */
export const MAX_BRAND_CARDS = 50;
/** RedStat allows only a few seller lookups per run, so one visit checks at most this many cards. */
export const MAX_CHECKS_PER_VISIT = 3;
/** A card checked less than this long ago is answered from memory and costs no quota. */
const SIGNAL_TTL_MS = 30 * 60_000;
/** An offer this far under the median, or more, is undercutting (same rule as the web app's lib/seller-prices.ts). */
export const UNDERCUT_PCT = 5;

export class BrandCardError extends Error {
  constructor(public code: "INVALID_KASPI_SKU" | "INVALID_RRP" | "TOO_MANY") {
    super(code);
  }
}

export type BrandCard = { kaspiSku: string; name?: string; rrp?: number; addedAt: string };
/** A change to one card: undefined keeps the value, null clears it. */
export type BrandCardChange = { name?: string | null; rrp?: number | null };
export type BrandSignal = {
  kaspiSku: string;
  name?: string;
  status: "OK" | "UNDERCUT" | "NO_SELLERS" | "UNAVAILABLE";
  reference?: "RRP" | "MEDIAN";
  rrp?: number;
  sellers?: number;
  undercutting?: number;
  median?: number;
  min?: number;
  checkedAt?: string;
};

const SKU = /^\d{5,12}$/;

export async function listBrandCards(workspaceId: string): Promise<BrandCard[]> {
  const { db, brandCardsTable } = await database();
  const rows = await db.select().from(brandCardsTable).where(eq(brandCardsTable.workspaceId, workspaceId)).orderBy(asc(brandCardsTable.createdAt), asc(brandCardsTable.kaspiSku));
  return rows.map(toCard);
}

const toCard = (row: { kaspiSku: string; name: string | null; rrp: number | null; createdAt: Date }): BrandCard => ({
  kaspiSku: row.kaspiSku,
  ...(row.name ? { name: row.name } : {}),
  ...(row.rrp ? { rrp: row.rrp } : {}),
  addedAt: row.createdAt.toISOString(),
});

const validRrp = (rrp: number) => Number.isFinite(rrp) && rrp > 0 && rrp <= 100_000_000;

/** Adds a card, or changes one already watched. A name or RRP left undefined keeps its value. */
export async function addBrandCard(workspaceId: string, kaspiSku: string, change: BrandCardChange = {}): Promise<BrandCard> {
  const sku = kaspiSku.trim();
  if (!SKU.test(sku)) throw new BrandCardError("INVALID_KASPI_SKU");
  if (typeof change.rrp === "number" && !validRrp(change.rrp)) throw new BrandCardError("INVALID_RRP");
  const values: { name?: string | null; rrp?: number | null } = {};
  if (change.name !== undefined) values.name = change.name?.trim().slice(0, 120) || null;
  if (change.rrp !== undefined) values.rrp = change.rrp;
  const { db, brandCardsTable } = await database();
  const [{ total }] = await db.select({ total: count() }).from(brandCardsTable).where(eq(brandCardsTable.workspaceId, workspaceId));
  const existing = await db.select().from(brandCardsTable).where(and(eq(brandCardsTable.workspaceId, workspaceId), eq(brandCardsTable.kaspiSku, sku)));
  if (!existing.length && total >= MAX_BRAND_CARDS) throw new BrandCardError("TOO_MANY");
  const [row] = existing.length
    ? Object.keys(values).length
      ? await db.update(brandCardsTable).set(values).where(and(eq(brandCardsTable.workspaceId, workspaceId), eq(brandCardsTable.kaspiSku, sku))).returning()
      : existing
    : await db.insert(brandCardsTable).values({ workspaceId, kaspiSku: sku, ...values }).returning();
  return toCard(row);
}

/**
 * A price list: each row sets a card's RRP (and its name, when given). A code not watched yet is
 * added while the card limit allows; the rest are counted as skipped.
 */
export async function importBrandPrices(workspaceId: string, rows: Array<{ kaspiSku: string; rrp: number; name?: string }>) {
  const known = new Set((await listBrandCards(workspaceId)).map((card) => card.kaspiSku));
  let room = MAX_BRAND_CARDS - known.size;
  const result = { updated: 0, added: 0, skipped: 0 };
  const seen = new Set<string>();
  for (const row of rows) {
    const sku = row.kaspiSku.trim();
    if (!SKU.test(sku) || !validRrp(row.rrp)) throw new BrandCardError(SKU.test(sku) ? "INVALID_RRP" : "INVALID_KASPI_SKU");
    // A code listed twice keeps its last price.
    const isNew = !known.has(sku) && !seen.has(sku);
    if (isNew && room <= 0) {
      result.skipped += 1;
      continue;
    }
    await addBrandCard(workspaceId, sku, { rrp: row.rrp, ...(row.name?.trim() ? { name: row.name } : {}) });
    if (isNew) {
      room -= 1;
      result.added += 1;
    } else if (!seen.has(sku)) {
      result.updated += 1;
    }
    seen.add(sku);
  }
  return result;
}

export async function removeBrandCard(workspaceId: string, kaspiSku: string) {
  const { db, brandCardsTable } = await database();
  await db.delete(brandCardsTable).where(and(eq(brandCardsTable.workspaceId, workspaceId), eq(brandCardsTable.kaspiSku, kaspiSku)));
  priceCache.delete(`${workspaceId}|${kaspiSku}`);
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const pricesOf = (sellers: Array<{ price?: number | null }>) => sellers.map((seller) => seller.price).filter((price): price is number => typeof price === "number" && Number.isFinite(price) && price > 0);

/**
 * One card's verdict from its sellers' prices, against the brand's RRP when it is set, else against
 * the sellers' own median. Sellers without a price are left out.
 */
export function signalFromSellers(kaspiSku: string, sellers: Array<{ price?: number | null }>, checkedAt: string, name?: string, rrp?: number): BrandSignal {
  const prices = pricesOf(sellers);
  const base = { kaspiSku, ...(name ? { name } : {}), ...(rrp ? { rrp } : {}), checkedAt };
  if (!prices.length) return { ...base, status: "NO_SELLERS", sellers: 0 };
  const reference = rrp ?? median(prices);
  const undercutting = prices.filter((price) => ((price - reference) / reference) * 100 <= -UNDERCUT_PCT).length;
  return { ...base, status: undercutting ? "UNDERCUT" : "OK", reference: rrp ? "RRP" : "MEDIAN", sellers: prices.length, undercutting, median: median(prices), min: Math.min(...prices) };
}

/** The sellers' prices of a card, as last read from RedStat; the verdict is worked out per visit, so a new RRP applies at once. */
const priceCache = new Map<string, { at: number; prices: number[]; checkedAt: string }>();
export const brandSignalCache = { clear: () => priceCache.clear() };

/**
 * Checks the workspace's cards. Prices read within SIGNAL_TTL_MS come from memory; of the rest, at
 * most MAX_CHECKS_PER_VISIT cards are asked of RedStat, oldest-checked first, and the others are
 * counted as unchecked so the page can say so. Without RedStat nothing is asked.
 */
export async function brandSignals(workspaceId: string, connector: RedstatConnector | null, now = Date.now()) {
  const cards = await listBrandCards(workspaceId);
  const key = (sku: string) => `${workspaceId}|${sku}`;
  const verdict = (card: BrandCard, hit: { prices: number[]; checkedAt: string }) => signalFromSellers(card.kaspiSku, hit.prices.map((price) => ({ price })), hit.checkedAt, card.name, card.rrp);
  const fresh = new Map<string, BrandSignal>();
  const due: BrandCard[] = [];
  for (const card of cards) {
    const hit = priceCache.get(key(card.kaspiSku));
    if (hit && now - hit.at < SIGNAL_TTL_MS) fresh.set(card.kaspiSku, verdict(card, hit));
    else due.push(card);
  }
  const unavailable = (card: BrandCard, checkedAt?: string): BrandSignal => ({ kaspiSku: card.kaspiSku, ...(card.name ? { name: card.name } : {}), ...(card.rrp ? { rrp: card.rrp } : {}), status: "UNAVAILABLE", ...(checkedAt ? { checkedAt } : {}) });
  if (!connector) {
    return { mode: "USER" as const, connected: false, cards: cards.map((card) => fresh.get(card.kaspiSku) ?? unavailable(card)), unchecked: 0 };
  }
  // Cards never checked go first, then the longest-unchecked ones.
  due.sort((a, b) => (priceCache.get(key(a.kaspiSku))?.at ?? 0) - (priceCache.get(key(b.kaspiSku))?.at ?? 0));
  const checking = due.slice(0, MAX_CHECKS_PER_VISIT);
  await Promise.all(checking.map(async (card) => {
    const checkedAt = new Date(now).toISOString();
    const result = await connector.getCompetitorData({ kaspiSku: card.kaspiSku }).catch(() => undefined);
    if (!result || result.status === "UNAVAILABLE" || result.status === "NOT_CONFIGURED") {
      fresh.set(card.kaspiSku, unavailable(card, checkedAt));
      return;
    }
    const hit = { at: now, prices: pricesOf(result.data?.sellers ?? []), checkedAt };
    priceCache.set(key(card.kaspiSku), hit);
    fresh.set(card.kaspiSku, verdict(card, hit));
  }));
  return {
    mode: "USER" as const,
    connected: true,
    cards: cards.filter((card) => fresh.has(card.kaspiSku)).map((card) => fresh.get(card.kaspiSku)!),
    unchecked: due.length - checking.length,
  };
}

/** The brand demo's one card: seven anonymous sellers (lib/demo-competitors.ts) and an example RRP the demo brand set. */
export const DEMO_RRP = 6990;

export function demoBrandCards(): BrandCard[] {
  const demo = getDemoCompetitors(DEMO_COMPETITOR_SKU)!;
  return [{ kaspiSku: DEMO_COMPETITOR_SKU, name: demoProducts[0].name, rrp: DEMO_RRP, addedAt: demo.refreshedAt }];
}

export function demoBrandSignals() {
  const demo = getDemoCompetitors(DEMO_COMPETITOR_SKU)!;
  return { mode: "DEMO" as const, connected: true, cards: [signalFromSellers(DEMO_COMPETITOR_SKU, demo.sellers ?? [], demo.refreshedAt, demoProducts[0].name, DEMO_RRP)], unchecked: 0 };
}
