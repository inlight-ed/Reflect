/**
 * Kaspi Merchant API (read-only): orders and their entries.
 * Reference: guide.kaspi.kz/partner/ru/shop/api/orders — GET /orders with
 * filter[orders][state], filter[orders][creationDate][$ge|$le] (ms), page[number|size] (≤100),
 * header X-Auth-Token, Content-Type application/vnd.api+json; entries via /orders/{id}/entries.
 */
import type { OrderStatus } from "../analytics";
import { normalizeStatus, type OrderInput } from "../user-data";
import { fetchWithTimeout } from "./net";

const BASE = () => (process.env["KASPI_API_BASE"] ?? "https://kaspi.kz/shop/api/v2").replace(/\/$/, "");
const DAY = 86_400_000;
// Kaspi limits how wide a creationDate filter may be; 14-day windows stay inside it.
const WINDOW_DAYS = 14;
// In the order an order goes through them: one that moves on while they are read is seen twice, never missed.
const STATES = ["NEW", "SIGN_REQUIRED", "PICKUP", "DELIVERY", "KASPI_DELIVERY", "ARCHIVE"] as const;
/**
 * Orders whose lines one run reads (one request per order), so a big shop does not hold a sync slot for
 * hours: the rest is read by the next run. KASPI_ORDERS_PER_RUN replaces it in tests.
 */
const ORDERS_PER_RUN = () => Number(process.env["KASPI_ORDERS_PER_RUN"]) || 3000;
/** Orders stored at a time: what is read stays read when a later request fails. */
const BATCH = 200;
/** Far beyond any real shop: stops a list that never ends instead of reading it for ever. */
const MAX_PAGES = 1000;

export class KaspiError extends Error {
  constructor(public code: "UNAUTHORIZED" | "UNAVAILABLE" | "BAD_RESPONSE") {
    super(code);
  }
}

type JsonApiResource = { id: string; type?: string; attributes?: Record<string, unknown>; relationships?: Record<string, { data?: { id: string; type: string } | null; links?: { related?: string } }> };

// Pauses between attempts for one request. KASPI_RETRY_DELAY_MS replaces them in tests.
const RETRY_DELAYS_MS = () => (process.env["KASPI_RETRY_DELAY_MS"] ? [Number(process.env["KASPI_RETRY_DELAY_MS"]), Number(process.env["KASPI_RETRY_DELAY_MS"])] : [2_000, 6_000]);

async function kaspiGetOnce(path: string, token: string) {
  const url = path.startsWith("http") ? path : `${BASE()}${path}`;
  // Links inside a response are followed only on the Kaspi host: the token must not go anywhere else.
  if (new URL(url).origin !== new URL(BASE()).origin) throw new KaspiError("BAD_RESPONSE");
  let response: Response;
  try {
    response = await fetchWithTimeout(url, { headers: { "X-Auth-Token": token, "Content-Type": "application/vnd.api+json", Accept: "application/vnd.api+json" }, timeoutMs: 20_000 });
  } catch {
    throw new KaspiError("UNAVAILABLE");
  }
  if (response.status === 401 || response.status === 403) throw new KaspiError("UNAUTHORIZED");
  // 429 (too many requests) and 5xx are temporary; other 4xx mean the request itself is wrong.
  if (!response.ok) throw new KaspiError(response.status >= 500 || response.status === 429 ? "UNAVAILABLE" : "BAD_RESPONSE");
  try {
    return (await response.json()) as { data?: JsonApiResource | JsonApiResource[]; included?: JsonApiResource[]; meta?: { pageCount?: number; totalCount?: number } };
  } catch {
    // A body that stalls or is cut off is as temporary as a timeout; a body that is not JSON is not.
    throw new KaspiError("UNAVAILABLE");
  }
}

/**
 * One Kaspi request, retried on timeouts, 429 and 5xx. Retrying here rather than around the whole
 * sync means a failure on order 2900 repeats that one request instead of starting over.
 */
async function kaspiGet(path: string, token: string) {
  const delays = RETRY_DELAYS_MS();
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await kaspiGetOnce(path, token);
    } catch (error) {
      if (attempt >= delays.length || !(error instanceof KaspiError) || error.code !== "UNAVAILABLE") throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}

function ordersPath(state: string, from: number, to: number, page: number) {
  const params = new URLSearchParams({
    "page[number]": String(page),
    "page[size]": "100",
    "filter[orders][state]": state,
    "filter[orders][creationDate][$ge]": String(from),
    "filter[orders][creationDate][$le]": String(to),
  });
  return `/orders?${params.toString()}`;
}

/** Cheap call that proves the token works. */
export async function testKaspiToken(token: string) {
  const now = Date.now();
  await kaspiGet(ordersPath("NEW", now - DAY, now, 0), token);
  return true;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  }));
  return results;
}

const str = (value: unknown) => (value === null || value === undefined ? undefined : String(value));
const num = (value: unknown) => (typeof value === "number" ? value : Number(value));

/** The code an order is stored under (user-data.ts cuts it the same way). */
const codeOf = (order: JsonApiResource) => (str(order.attributes?.code) ?? order.id).trim().slice(0, 80);
const rawStatus = (order: JsonApiResource) => str(order.attributes?.status) ?? str(order.attributes?.state) ?? "";
const createdAt = (order: JsonApiResource) => num(order.attributes?.creationDate) || 0;

/** Every order created in the window, in all states, once each. New orders shift the pages, so one may come twice. */
async function listWindow(token: string, from: number, to: number) {
  const orders = new Map<string, JsonApiResource>();
  for (const state of STATES) {
    for (let page = 0; ; page += 1) {
      // Half a list must not pass for a whole one.
      if (page >= MAX_PAGES) throw new KaspiError("BAD_RESPONSE");
      const before = orders.size;
      const body = await kaspiGet(ordersPath(state, from, to, page), token);
      const data = Array.isArray(body.data) ? body.data : [];
      for (const order of data) orders.set(order.id, order);
      const pageCount = body.meta?.pageCount;
      if (data.length < 100 || (pageCount !== undefined ? page + 1 >= pageCount : orders.size === before)) break;
    }
  }
  return orders;
}

export type KnownOrder = { statuses: Set<string>; /** Its lines were read from Kaspi before. */ fromApi: boolean };
export type StatusChange = { orderCode: string; status: OrderStatus };
export type KaspiReadOptions = {
  /** Orders already stored, by code: their lines are not read again, only a changed status is reported. */
  known?: Map<string, KnownOrder>;
  /** Stores what was read so far. Called in order, so what is stored has no holes. */
  onBatch?: (batch: { lines: OrderInput[]; changes: StatusChange[] }) => Promise<void>;
  /** Start from the oldest order: for filling the time since a complete sync. */
  oldestFirst?: boolean;
};

/**
 * Pulls orders created in the last `days` days and flattens them to order lines. With `since`
 * only orders created after that moment are read (never further back than `days`): Kaspi has no
 * "changed since" filter, so the caller passes a start far enough back to pick up status changes.
 * Lists are cheap (100 orders a request), lines cost a request per order. `truncated` means the
 * run's share of orders was used up and older (or, oldest first, newer) ones are still unread.
 */
export async function fetchKaspiOrders(token: string, days = 60, since?: Date, { known, onBatch, oldestFirst = false }: KaspiReadOptions = {}): Promise<{ lines: OrderInput[]; orders: number; truncated: boolean }> {
  const now = Date.now();
  const from = Math.max(now - days * DAY, since?.getTime() ?? 0);
  const windows: Array<{ start: number; end: number }> = [];
  for (let end = now; end > from; end -= WINDOW_DAYS * DAY) windows.push({ start: Math.max(from, end - WINDOW_DAYS * DAY), end });
  if (oldestFirst) windows.reverse();

  const productNames: ProductNames = new Map();
  const seen = new Set<string>();
  const lines: OrderInput[] = [];
  let left = ORDERS_PER_RUN();
  for (const { start, end } of windows) {
    // Windows share their edge, so an order created at that very moment is in both.
    const listed = [...(await listWindow(token, start, end)).values()].filter((order) => !seen.has(order.id));
    for (const order of listed) seen.add(order.id);
    const changes = listed.flatMap((order): StatusChange[] => {
      const stored = known?.get(codeOf(order));
      const status = normalizeStatus(rawStatus(order));
      return stored && [...stored.statuses].some((value) => value !== status) ? [{ orderCode: codeOf(order), status }] : [];
    });
    if (changes.length) await onBatch?.({ lines: [], changes });

    const unread = listed.filter((order) => !known?.get(codeOf(order))?.fromApi)
      .sort((a, b) => (oldestFirst ? createdAt(a) - createdAt(b) : createdAt(b) - createdAt(a)));
    for (let index = 0; index < unread.length;) {
      if (left <= 0) return { lines, orders: seen.size, truncated: true };
      const batch = unread.slice(index, index + Math.min(BATCH, left));
      const read = await fetchLines(token, batch, productNames);
      await onBatch?.({ lines: read, changes: [] });
      for (const line of read) lines.push(line);
      index += batch.length;
      left -= batch.length;
    }
  }
  return { lines, orders: seen.size, truncated: false };
}

type ProductNames = Map<string, { code?: string; name?: string }>;

async function fetchLines(token: string, orders: JsonApiResource[], productNames: ProductNames): Promise<OrderInput[]> {
  const lineGroups = await mapLimit(orders, 4, async (order) => {
    const attributes = order.attributes ?? {};
    const code = codeOf(order);
    const created = num(attributes.creationDate);
    const status = rawStatus(order);
    const entriesBody = await kaspiGet(`/orders/${encodeURIComponent(order.id)}/entries`, token);
    const entries = Array.isArray(entriesBody.data) ? entriesBody.data : [];
    const included = new Map((entriesBody.included ?? []).map((item) => [`${item.type}:${item.id}`, item]));
    const lines: OrderInput[] = [];
    for (const entry of entries) {
      const ea = entry.attributes ?? {};
      const offer = (ea.offer ?? {}) as Record<string, unknown>;
      let productCode = str(offer.code);
      let productName = str(offer.name);
      const productRef = entry.relationships?.product;
      if (!productCode && productRef?.data) {
        const cached = productNames.get(productRef.data.id) ?? (() => {
          const inc = included.get(`${productRef.data!.type}:${productRef.data!.id}`);
          return inc ? { code: str(inc.attributes?.code), name: str(inc.attributes?.name) } : undefined;
        })();
        if (cached) {
          productCode = cached.code;
          productName ??= cached.name;
        } else if (productRef.links?.related) {
          try {
            const productBody = await kaspiGet(productRef.links.related, token);
            const product = Array.isArray(productBody.data) ? productBody.data[0] : productBody.data;
            const value = { code: str(product?.attributes?.code), name: str(product?.attributes?.name) };
            productNames.set(productRef.data.id, value);
            productCode = value.code;
            productName ??= value.name;
          } catch {
            // keep the entry with what we have
          }
        }
      }
      const quantity = num(ea.quantity) || 1;
      const totalPrice = num(ea.totalPrice);
      const basePrice = num(ea.basePrice);
      lines.push({
        orderCode: code,
        orderedAt: Number.isFinite(created) ? new Date(created).toISOString() : new Date().toISOString(),
        sku: productCode ?? str(ea.entryNumber) ?? entry.id,
        productName: productName ?? str((ea.category as Record<string, unknown> | undefined)?.title) ?? null,
        quantity,
        amount: Number.isFinite(totalPrice) ? totalPrice : Number.isFinite(basePrice) ? basePrice * quantity : 0,
        status,
      });
    }
    return lines;
  });
  return lineGroups.flat();
}
