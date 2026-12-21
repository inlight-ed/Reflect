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
  constructor(public code: "INVALID_KASPI_SKU" | "TOO_MANY") {
    super(code);
  }
}

export type BrandCard = { kaspiSku: string; name?: string; addedAt: string };
export type BrandSignal = {
  kaspiSku: string;
  name?: string;
  status: "OK" | "UNDERCUT" | "NO_SELLERS" | "UNAVAILABLE";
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
  return rows.map((row) => ({ kaspiSku: row.kaspiSku, ...(row.name ? { name: row.name } : {}), addedAt: row.createdAt.toISOString() }));
}

/** Adds a card, or renames one already watched. */
export async function addBrandCard(workspaceId: string, kaspiSku: string, name?: string): Promise<BrandCard> {
  const sku = kaspiSku.trim();
  if (!SKU.test(sku)) throw new BrandCardError("INVALID_KASPI_SKU");
  const label = name?.trim().slice(0, 120) || null;
  const { db, brandCardsTable } = await database();
  const [{ total }] = await db.select({ total: count() }).from(brandCardsTable).where(eq(brandCardsTable.workspaceId, workspaceId));
  const existing = await db.select().from(brandCardsTable).where(and(eq(brandCardsTable.workspaceId, workspaceId), eq(brandCardsTable.kaspiSku, sku)));
  if (!existing.length && total >= MAX_BRAND_CARDS) throw new BrandCardError("TOO_MANY");
  const [row] = await db.insert(brandCardsTable).values({ workspaceId, kaspiSku: sku, name: label })
    .onConflictDoUpdate({ target: [brandCardsTable.workspaceId, brandCardsTable.kaspiSku], set: { name: label } })
    .returning();
  return { kaspiSku: row.kaspiSku, ...(row.name ? { name: row.name } : {}), addedAt: row.createdAt.toISOString() };
}

export async function removeBrandCard(workspaceId: string, kaspiSku: string) {
  const { db, brandCardsTable } = await database();
  await db.delete(brandCardsTable).where(and(eq(brandCardsTable.workspaceId, workspaceId), eq(brandCardsTable.kaspiSku, kaspiSku)));
  signalCache.delete(`${workspaceId}|${kaspiSku}`);
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** One card's verdict from its sellers' prices. Sellers without a price are left out. */
export function signalFromSellers(kaspiSku: string, sellers: Array<{ price?: number | null }>, checkedAt: string, name?: string): BrandSignal {
  const prices = sellers.map((seller) => seller.price).filter((price): price is number => typeof price === "number" && Number.isFinite(price) && price > 0);
  const base = { kaspiSku, ...(name ? { name } : {}), checkedAt };
  if (!prices.length) return { ...base, status: "NO_SELLERS", sellers: 0 };
  const reference = median(prices);
  const undercutting = prices.filter((price) => ((price - reference) / reference) * 100 <= -UNDERCUT_PCT).length;
  return { ...base, status: undercutting ? "UNDERCUT" : "OK", sellers: prices.length, undercutting, median: reference, min: Math.min(...prices) };
}

const signalCache = new Map<string, { at: number; signal: BrandSignal }>();
export const brandSignalCache = { clear: () => signalCache.clear() };

/**
 * Checks the workspace's cards. Fresh results come from memory; of the rest, at most
 * MAX_CHECKS_PER_VISIT cards are asked of RedStat, oldest-checked first, and the others are
 * counted as unchecked so the page can say so. Without RedStat nothing is asked.
 */
export async function brandSignals(workspaceId: string, connector: RedstatConnector | null, now = Date.now()) {
  const cards = await listBrandCards(workspaceId);
  const fresh = new Map<string, BrandSignal>();
  const due: BrandCard[] = [];
  for (const card of cards) {
    const hit = signalCache.get(`${workspaceId}|${card.kaspiSku}`);
    if (hit && now - hit.at < SIGNAL_TTL_MS) fresh.set(card.kaspiSku, { ...hit.signal, ...(card.name ? { name: card.name } : {}) });
    else due.push(card);
  }
  if (!connector) {
    return { mode: "USER" as const, connected: false, cards: cards.map((card) => fresh.get(card.kaspiSku) ?? { kaspiSku: card.kaspiSku, ...(card.name ? { name: card.name } : {}), status: "UNAVAILABLE" as const }), unchecked: 0 };
  }
  // Cards never checked go first, then the longest-unchecked ones.
  due.sort((a, b) => (signalCache.get(`${workspaceId}|${a.kaspiSku}`)?.at ?? 0) - (signalCache.get(`${workspaceId}|${b.kaspiSku}`)?.at ?? 0));
  const checking = due.slice(0, MAX_CHECKS_PER_VISIT);
  const checked = await Promise.all(checking.map(async (card) => {
    const checkedAt = new Date(now).toISOString();
    const result = await connector.getCompetitorData({ kaspiSku: card.kaspiSku }).catch(() => undefined);
    if (!result || result.status === "UNAVAILABLE" || result.status === "NOT_CONFIGURED") {
      return { kaspiSku: card.kaspiSku, ...(card.name ? { name: card.name } : {}), status: "UNAVAILABLE" as const, checkedAt };
    }
    const signal = signalFromSellers(card.kaspiSku, result.data?.sellers ?? [], checkedAt, card.name);
    signalCache.set(`${workspaceId}|${card.kaspiSku}`, { at: now, signal });
    return signal;
  }));
  for (const signal of checked) fresh.set(signal.kaspiSku, signal);
  return {
    mode: "USER" as const,
    connected: true,
    cards: cards.filter((card) => fresh.has(card.kaspiSku)).map((card) => fresh.get(card.kaspiSku)!),
    unchecked: due.length - checking.length,
  };
}

/** The brand demo: its one card with seven anonymous sellers (lib/demo-competitors.ts). */
export function demoBrandSignals() {
  const demo = getDemoCompetitors(DEMO_COMPETITOR_SKU)!;
  return { mode: "DEMO" as const, connected: true, cards: [signalFromSellers(DEMO_COMPETITOR_SKU, demo.sellers ?? [], demo.refreshedAt, demoProducts[0].name)], unchecked: 0 };
}
