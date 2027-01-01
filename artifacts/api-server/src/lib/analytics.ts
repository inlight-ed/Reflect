/**
 * Analytics over a seller's own data. Pure functions: no I/O, so they are easy to test.
 *
 * Inputs are order lines (from a Kaspi export, the template or the Kaspi API), the product
 * catalogue (cost, stock, lead time, commission) and optional ad spend.
 */
import type { ConfidenceSignalKey } from "@workspace/api-zod";
import { scoreConfidence, type ConfidenceCheck } from "./confidence";

export type OrderStatus = "SOLD" | "PENDING" | "CANCELLED" | "RETURNED";
export type OrderLine = { orderCode: string; orderedAt: Date; sku: string; productName: string | null; quantity: number; amount: number; status: string };
export type CatalogItem = { sku: string; name: string | null; category: string | null; kaspiCode: string | null; costPrice: number | null; stock: number | null; leadTimeDays: number | null; commissionPct: number | null; stockUpdatedAt: Date | null; logisticsCost?: number | null; otherCost?: number | null };
/** Parts of a product's cost that are not known, so its profit is partly an estimate. */
export type MissingCost = "COST" | "COMMISSION" | "LOGISTICS";
export type AdLine = { day: string; sku: string; channel: string; spend: number };
export type Period = 7 | 30 | 90;
export type Compare = "previous" | "year";

export const DEFAULT_LEAD_TIME_DAYS = 14;
export const SAFETY_DAYS = 7;
/** A result closer to zero than this (₸) is break-even: a warning about a loss of 0 ₸ helps nobody. */
export const MIN_LOSS = 1;
/** Used only when the seller has not entered a commission; the UI marks it as an assumption. */
export const DEFAULT_COMMISSION_PCT = 12;

const DAY = 86_400_000;
const isDemand = (status: string) => status === "SOLD" || status === "PENDING";
// + 0 turns -0 (a tiny negative rounded away) into a plain zero.
export const round = (value: number, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits + 0;

/** Kaspi's day: Almaty, UTC+5 all year. */
const ALMATY_OFFSET = 5 * 3_600_000;
const dayStart = (time: number) => Math.floor((time + ALMATY_OFFSET) / DAY) * DAY - ALMATY_OFFSET;
/** Calendar date in Almaty, YYYY-MM-DD. */
export const almatyDay = (date: Date) => new Date(date.getTime() + ALMATY_OFFSET).toISOString().slice(0, 10);

/** Start of the first day the orders cover; null without orders. */
function ordersStart(lines: OrderLine[]): Date | null {
  let first = Infinity;
  for (const line of lines) first = Math.min(first, line.orderedAt.getTime());
  return Number.isFinite(first) ? new Date(dayStart(first)) : null;
}

/**
 * The moment the orders reach: just after the last one. An export with dates but no time is stored with
 * noon on every order, so when the whole last day is noon that day is there in full.
 */
export function ordersEnd(lines: OrderLine[]): Date | null {
  let last = 0;
  for (const line of lines) last = Math.max(last, line.orderedAt.getTime());
  if (!last) return null;
  const start = dayStart(last);
  const dateOnly = lines.every((line) => line.orderedAt.getTime() < start || line.orderedAt.getTime() === start + DAY / 2);
  return new Date(dateOnly ? start + DAY - 1 : last + 1);
}

export type Window = { from: Date; to: Date };

/**
 * `period` calendar days in Almaty, the same days the Kaspi cabinet shows, ending with the day the data
 * reaches (`now`). That day may be known only in part, so the comparison is the same number of days cut at
 * the same time of day: a morning is compared with a morning, not with a whole day.
 */
export function windows(now: Date, period: Period, compare: Compare): { current: Window; comparison: Window } {
  // -1 ms: `now` is an exclusive end, so exactly midnight still belongs to the day before.
  const current = { from: new Date(dayStart(now.getTime() - 1) - (period - 1) * DAY), to: now };
  const shift = compare === "year" ? 365 * DAY : period * DAY;
  return { current, comparison: { from: new Date(current.from.getTime() - shift), to: new Date(current.to.getTime() - shift) } };
}

/**
 * Whether the earlier period can be compared with: the workspace's data must cover all of it. A part-covered
 * period would turn flat sales into growth. It is the workspace's first order that counts, not the product's:
 * a product that started selling later really had no sales before.
 */
export function hasComparison(lines: OrderLine[], now: Date, period: Period, compare: Compare): boolean {
  const start = ordersStart(lines);
  return start !== null && start <= windows(now, period, compare).comparison.from;
}

const inWindow = (date: Date, window: Window) => date >= window.from && date < window.to;

/**
 * Ad spend comes per calendar day (YYYY-MM-DD), orders with an exact time. A day counts for the window
 * when its midday in Almaty falls inside it, so a window of N days gets N days of spend, and the last day's
 * spend counts only once most of that day's orders are in.
 */
export const adDayInWindow = (day: string, window: Window) => {
  const midday = Date.parse(`${day}T12:00:00+05:00`);
  return midday >= window.from.getTime() && midday < window.to.getTime();
};

/** `delivered` counts lines that reached the buyer (sold or returned): the base for the return rate. */
type Totals = { revenue: number; units: number; orders: number; returned: number; delivered: number; lines: number };
const noTotals = (): Totals => ({ revenue: 0, units: 0, orders: 0, returned: 0, delivered: 0, lines: 0 });
function totals(lines: OrderLine[], window: Window): Totals {
  const codes = new Set<string>();
  const result = noTotals();
  for (const line of lines) {
    if (!inWindow(line.orderedAt, window)) continue;
    result.lines += 1;
    if (line.status === "RETURNED") result.returned += 1;
    if (line.status === "SOLD" || line.status === "RETURNED") result.delivered += 1;
    if (!isDemand(line.status)) continue;
    result.revenue += line.amount;
    result.units += line.quantity;
    codes.add(line.orderCode);
  }
  result.orders = codes.size;
  return result;
}

export const pctChange = (current: number, previous: number) => (previous > 0 ? round(((current - previous) / previous) * 100, 1) : null);

export type Opportunity = "SCALE" | "FIX" | "DEFEND" | "STOP" | "WATCH";

export type SkuStats = {
  sku: string;
  name: string;
  category: string | null;
  kaspiCode: string | null;
  revenue: number;
  units: number;
  orders: number;
  /** The comparison period; 0 when the data does not cover it (see hasComparison), and trendPct is null. */
  previousRevenue: number;
  previousOrders: number;
  trendPct: number | null;
  avgPrice: number | null;
  previousAvgPrice: number | null;
  velocity: number;
  stock: number | null;
  stockUpdatedAt: Date | null;
  coverDays: number | null;
  stockoutDate: string | null;
  leadTimeDays: number;
  reorderQty: number | null;
  costPrice: number | null;
  commissionPct: number;
  commissionAssumed: boolean;
  /** Per unit, ₸: delivery the seller pays and other costs such as packaging. */
  logisticsCost: number | null;
  otherCost: number | null;
  /** Per unit after commission, cost price, logistics and other costs. */
  unitMargin: number | null;
  marginPct: number | null;
  /** Profit for the period: unit margin × units − ad spend on the SKU. */
  netProfit: number | null;
  adVerdict: "loss" | "even" | "ok" | "unknown";
  missingCosts: MissingCost[];
  adSpend: number;
  roas: number | null;
  breakevenRoas: number | null;
  returnRate: number | null;
  historyDays: number;
  firstHalfRevenue: number;
  secondHalfRevenue: number;
  opportunity: Opportunity;
};

export function classify(stats: Omit<SkuStats, "opportunity">): Opportunity {
  if ((stats.coverDays !== null && stats.coverDays < 7) || (stats.marginPct !== null && stats.marginPct < 0)) return "STOP";
  if (stats.trendPct !== null && stats.trendPct <= -15) return "DEFEND";
  if ((stats.marginPct !== null && stats.marginPct < 0.1) || (stats.returnRate !== null && stats.returnRate > 0.1)) return "FIX";
  if (stats.trendPct !== null && stats.trendPct >= 10 && (stats.marginPct === null || stats.marginPct >= 0.15) && (stats.coverDays === null || stats.coverDays >= 21)) return "SCALE";
  return "WATCH";
}

export function skuStats(lines: OrderLine[], catalog: CatalogItem[], ads: AdLine[], now: Date, period: Period, compare: Compare): SkuStats[] {
  const { current, comparison } = windows(now, period, compare);
  const comparable = hasComparison(lines, now, period, compare);
  const elapsed = current.to.getTime() - current.from.getTime();
  const half = new Date(current.from.getTime() + elapsed / 2);
  const bySku = new Map<string, OrderLine[]>();
  for (const line of lines) {
    const list = bySku.get(line.sku) ?? [];
    list.push(line);
    bySku.set(line.sku, list);
  }
  const catalogBySku = new Map(catalog.map((item) => [item.sku, item]));
  const adBySku = new Map<string, number>();
  for (const ad of ads) {
    if (!ad.sku || !adDayInWindow(ad.day, current)) continue;
    adBySku.set(ad.sku, (adBySku.get(ad.sku) ?? 0) + ad.spend);
  }
  // A catalog product with ads counts even with no stock and no sales: that spend is its own loss.
  const skus = new Set([...bySku.keys(), ...catalog.filter((item) => (item.stock ?? 0) > 0 || (adBySku.get(item.sku) ?? 0) > 0).map((item) => item.sku)]);

  const result: SkuStats[] = [];
  for (const sku of skus) {
    const skuLines = bySku.get(sku) ?? [];
    const item = catalogBySku.get(sku);
    const cur = totals(skuLines, current);
    const earlier = totals(skuLines, comparison);
    const prev = comparable ? earlier : noTotals();
    const firstHalf = totals(skuLines, { from: current.from, to: half });
    const secondHalf = totals(skuLines, { from: half, to: current.to });
    const first = skuLines.reduce((min, line) => (line.orderedAt < min ? line.orderedAt : min), now);
    // Days the SKU has been on sale, counting today as a day: a first sale today means one day of
    // history, not the whole period, or a new SKU's sales would be spread thin and its stock would
    // look safe for longer than it is. A SKU with no sales has no velocity to spread.
    const historyDays = Math.ceil((now.getTime() - first.getTime()) / DAY);
    // The last day of the period may be known only in part, so the time that has passed counts, not N days.
    const effectiveDays = skuLines.length ? Math.min(elapsed / DAY, Math.max(1, historyDays)) : period;
    const velocity = cur.units / effectiveDays;
    const avgPrice = cur.units > 0 ? cur.revenue / cur.units : null;
    const previousAvgPrice = prev.units > 0 ? prev.revenue / prev.units : null;
    const stock = item?.stock ?? null;
    const coverDays = stock !== null && velocity > 0 ? round(stock / velocity, 1) : null;
    const leadTimeDays = item?.leadTimeDays ?? DEFAULT_LEAD_TIME_DAYS;
    const reorderQty = stock !== null && velocity > 0 ? Math.max(0, Math.ceil(velocity * (leadTimeDays + SAFETY_DAYS) - stock)) : null;
    const commissionAssumed = item?.commissionPct == null;
    const commissionPct = item?.commissionPct ?? DEFAULT_COMMISSION_PCT;
    const costPrice = item?.costPrice ?? null;
    const logisticsCost = item?.logisticsCost ?? null;
    const otherCost = item?.otherCost ?? null;
    // Logistics and other costs count as 0 when not given; missingCosts says so, never silently.
    const unitMargin = costPrice !== null && avgPrice !== null ? avgPrice * (1 - commissionPct / 100) - costPrice - (logisticsCost ?? 0) - (otherCost ?? 0) : null;
    const marginPct = unitMargin !== null && avgPrice ? unitMargin / avgPrice : null;
    const adSpend = adBySku.get(sku) ?? 0;
    // With nothing sold there is no cost to know: the ads are the whole result.
    const netProfit = unitMargin !== null ? unitMargin * cur.units - adSpend : cur.units === 0 && adSpend > 0 ? -adSpend : null;
    // Compare money at currency precision, never the displayed ROAS ratios.
    const balance = netProfit === null ? null : round(netProfit, 2);
    const adVerdict: SkuStats["adVerdict"] = adSpend <= 0 || balance === null ? "unknown"
      : balance <= -MIN_LOSS ? "loss" : balance < MIN_LOSS ? "even" : "ok";
    const missingCosts: MissingCost[] = [];
    if (costPrice === null) missingCosts.push("COST");
    if (commissionAssumed) missingCosts.push("COMMISSION");
    if (logisticsCost === null) missingCosts.push("LOGISTICS");
    const roas = adSpend > 0 ? cur.revenue / adSpend : null;
    const breakevenRoas = marginPct !== null && marginPct > 0 ? 1 / marginPct : null;
    const name = item?.name || skuLines.find((line) => line.productName)?.productName || sku;
    const base = {
      sku,
      name,
      category: item?.category ?? null,
      kaspiCode: item?.kaspiCode ?? null,
      revenue: round(cur.revenue),
      units: round(cur.units, 2),
      orders: cur.orders,
      previousRevenue: round(prev.revenue),
      previousOrders: prev.orders,
      trendPct: pctChange(cur.revenue, prev.revenue),
      avgPrice: avgPrice === null ? null : round(avgPrice),
      previousAvgPrice: previousAvgPrice === null ? null : round(previousAvgPrice),
      velocity: round(velocity, 2),
      stock,
      stockUpdatedAt: item?.stockUpdatedAt ?? null,
      coverDays,
      stockoutDate: coverDays !== null ? almatyDay(new Date(now.getTime() + coverDays * DAY)) : null,
      leadTimeDays,
      reorderQty,
      costPrice,
      commissionPct,
      commissionAssumed,
      logisticsCost,
      otherCost,
      unitMargin: unitMargin === null ? null : round(unitMargin),
      marginPct: marginPct === null ? null : round(marginPct, 3),
      netProfit: balance,
      adVerdict,
      missingCosts,
      adSpend: round(adSpend, 2),
      roas: roas === null ? null : round(roas, 2),
      breakevenRoas: breakevenRoas === null ? null : round(breakevenRoas, 2),
      // Of what reached buyers, the share sent back. Cancelled and still pending lines are not deliveries.
      returnRate: cur.delivered > 0 ? round(cur.returned / cur.delivered, 3) : null,
      historyDays,
      firstHalfRevenue: firstHalf.revenue,
      secondHalfRevenue: secondHalf.revenue,
    };
    if (base.revenue === 0 && round(earlier.revenue) === 0 && (stock ?? 0) === 0 && !(item && adSpend > 0)) continue;
    result.push({ ...base, opportunity: classify(base) });
  }
  return result.sort((a, b) => b.revenue - a.revenue);
}

// ---------- Recommendations ----------

export type ActionType = "SCALE" | "OPTIMIZE" | "DEFEND" | "FIX" | "WATCH" | "RESTOCK";
export type UserAction = {
  key: string;
  type: ActionType;
  sku: string;
  object: string;
  reasonKey: string;
  recommendationKey: string;
  params: Record<string, string | number>;
  impactAmount: number;
  confidence: number;
  confidenceBasis: { supporting: number; total: number; signals: ConfidenceCheck[] };
};

const check = (key: ConfidenceSignalKey, met: boolean): ConfidenceCheck => ({ key, met });

function common(stats: SkuStats, now: Date): Record<string, ConfidenceCheck> {
  const stockFresh = stats.stockUpdatedAt !== null && now.getTime() - stats.stockUpdatedAt.getTime() < 7 * DAY;
  const firstDir = Math.sign(stats.firstHalfRevenue - (stats.previousRevenue / 2));
  const secondDir = Math.sign(stats.secondHalfRevenue - (stats.previousRevenue / 2));
  return {
    history: check("enough_history", stats.historyDays >= 14 && stats.units >= 10),
    stockFresh: check("stock_fresh", stockFresh),
    consistent: check("trend_consistent", stats.trendPct !== null && firstDir !== 0 && firstDir === secondDir),
    cost: check("cost_known", stats.costPrice !== null),
    commission: check("commission_known", !stats.commissionAssumed),
  };
}

// Stopping ads cannot save more than the spend, even with negative product margin.
export function adLoss(s: SkuStats) {
  return Math.min(s.adSpend, Math.max(0, -(s.netProfit ?? 0)));
}

export function recommendations(stats: SkuStats[], now: Date): UserAction[] {
  const candidates: UserAction[] = [];
  const push = (type: ActionType, s: SkuStats, reasonKey: string, recommendationKey: string, params: Record<string, string | number>, impactAmount: number, signals: ConfidenceCheck[]) => {
    candidates.push({ key: `${type}:${s.sku}`, type, sku: s.sku, object: s.name, reasonKey, recommendationKey, params, impactAmount: Math.max(0, Math.round(impactAmount)), ...scoreConfidence(signals) });
  };

  for (const s of stats) {
    const c = common(s, now);
    if (s.coverDays !== null && s.velocity > 0 && s.coverDays < s.leadTimeDays + SAFETY_DAYS && s.avgPrice) {
      const shortDays = s.leadTimeDays + SAFETY_DAYS - s.coverDays;
      push("RESTOCK", s, "action.restock.reason", "action.restock.next", { days: Math.floor(s.coverDays), lead: s.leadTimeDays, qty: s.reorderQty ?? 0, date: s.stockoutDate ?? "" },
        s.velocity * s.avgPrice * shortDays,
        [c.history, c.stockFresh, check("demand_growing", s.trendPct !== null && s.trendPct >= 0), c.consistent]);
    }
    if (s.marginPct !== null && s.marginPct < 0.1 && s.revenue > 0) {
      push("FIX", s, "action.margin.reason", "action.margin.next", { margin: round(s.marginPct * 100, 1), commission: s.commissionPct },
        (0.15 - s.marginPct) * s.revenue,
        [c.cost, c.commission, c.history]);
    }
    if (s.adVerdict === "loss") {
      const noSales = s.units === 0;
      push("OPTIMIZE", s, noSales ? "action.ads.noSales" : "action.ads.reason", "action.ads.next", { spend: s.adSpend },
        adLoss(s),
        // Cost and commission do not matter when nothing was sold.
        [...(noSales ? [] : [c.cost, c.commission]), c.history, check("ads_attributed", s.adSpend > 0)]);
    }
    if (s.trendPct !== null && s.trendPct >= 10 && (s.marginPct === null || s.marginPct >= 0.15) && (s.coverDays === null || s.coverDays >= 21)) {
      push("SCALE", s, "action.scale.reason", "action.scale.next", { trend: s.trendPct, margin: s.marginPct === null ? "—" : round(s.marginPct * 100, 1), days: s.coverDays === null ? "—" : Math.floor(s.coverDays) },
        s.revenue * 0.1,
        [check("demand_growing", true), c.consistent, check("stock_sufficient", s.coverDays !== null && s.coverDays >= 21), check("margin_healthy", s.marginPct !== null && s.marginPct >= 0.15), c.history]);
    }
    if (s.trendPct !== null && s.trendPct <= -15 && s.previousRevenue > 0) {
      const priceStable = s.avgPrice !== null && s.previousAvgPrice !== null && Math.abs(s.avgPrice - s.previousAvgPrice) / s.previousAvgPrice < 0.03;
      push("DEFEND", s, "action.defend.reason", "action.defend.next", { trend: Math.abs(s.trendPct), lost: Math.round(s.previousRevenue - s.revenue) },
        s.previousRevenue - s.revenue,
        [c.history, c.consistent, check("stock_sufficient", s.coverDays === null || s.coverDays >= 14), check("price_stable", priceStable)]);
    }
  }

  // One action per product and at most two of a kind, so a single issue cannot crowd out the rest.
  const ranked = candidates.sort((a, b) => b.impactAmount * b.confidence - a.impactAmount * a.confidence);
  const seen = new Set<string>();
  const perType = new Map<ActionType, number>();
  const picked: UserAction[] = [];
  for (const action of ranked) {
    if (seen.has(action.sku) || (perType.get(action.type) ?? 0) >= 2) continue;
    seen.add(action.sku);
    perType.set(action.type, (perType.get(action.type) ?? 0) + 1);
    picked.push(action);
    if (picked.length === 6) break;
  }
  return picked;
}

// ---------- Overview ----------

export type MetricOut = { label: string; value: string; amount: number; unit: "CURRENCY" | "COUNT" | "MULTIPLIER" | "DAYS"; change: string; changePct: number | null; positive: boolean; estimated?: boolean };

export function overviewMetrics(lines: OrderLine[], stats: SkuStats[], now: Date, period: Period, compare: Compare, unattributedSpend = 0): MetricOut[] {
  const { current, comparison } = windows(now, period, compare);
  const cur = totals(lines, current);
  const prev = hasComparison(lines, now, period, compare) ? totals(lines, comparison) : noTotals();
  const metric = (label: string, amount: number, previous: number, unit: MetricOut["unit"], higherIsBetter = true): MetricOut => {
    const changePct = pctChange(amount, previous);
    return { label, value: String(round(amount, 2)), amount: round(amount, 2), unit, change: changePct === null ? "—" : `${changePct > 0 ? "+" : ""}${changePct}%`, changePct, positive: changePct === null ? true : higherIsBetter ? changePct >= 0 : changePct <= 0 };
  };
  const withCost = stats.filter((s) => s.unitMargin !== null);
  const result = [
    metric("metric.revenue", cur.revenue, prev.revenue, "CURRENCY"),
    metric("metric.orders", cur.orders, prev.orders, "COUNT"),
    metric("metric.aov", cur.orders ? cur.revenue / cur.orders : 0, prev.orders ? prev.revenue / prev.orders : 0, "CURRENCY"),
  ];
  if (withCost.length) {
    // Profit after commission, cost price, logistics, other costs, the SKU's ads and ads tied to no SKU.
    // A SKU without a calculable margin still carries its own spend.
    const profit = round(stats.reduce((sum, s) => sum + (s.netProfit ?? -s.adSpend), 0) - unattributedSpend, 2);
    // An estimate, not a fact, when any sold item misses a cost part or has no cost price at all.
    const sold = stats.filter((s) => s.units > 0);
    const estimated = sold.some((s) => s.missingCosts.length > 0);
    result.push({ ...metric("metric.netProfit", profit, 0, "CURRENCY"), change: "—", changePct: null, positive: profit >= 0, estimated });
  } else {
    result.push(metric("metric.units", cur.units, prev.units, "COUNT"));
  }
  return result;
}

export type SeriesPoint = { period: string; total: number; previous: number | null; orders: number };

export function revenueSeries(lines: OrderLine[], now: Date, period: Period, compare: Compare): SeriesPoint[] {
  const { current, comparison } = windows(now, period, compare);
  const comparable = hasComparison(lines, now, period, compare);
  const bucketDays = period === 90 ? 7 : 1;
  const buckets = Math.ceil(period / bucketDays);
  const points = Array.from({ length: buckets }, (_, index) => ({
    period: almatyDay(new Date(current.from.getTime() + index * bucketDays * DAY)),
    total: 0,
    previous: 0,
    orders: 0,
  }));
  const orderSets = points.map(() => new Set<string>());
  for (const line of lines) {
    if (!isDemand(line.status)) continue;
    if (inWindow(line.orderedAt, current)) {
      const index = Math.min(buckets - 1, Math.floor((line.orderedAt.getTime() - current.from.getTime()) / (bucketDays * DAY)));
      points[index].total += line.amount;
      orderSets[index].add(line.orderCode);
    } else if (inWindow(line.orderedAt, comparison)) {
      const index = Math.min(buckets - 1, Math.floor((line.orderedAt.getTime() - comparison.from.getTime()) / (bucketDays * DAY)));
      points[index].previous += line.amount;
    }
  }
  return points.map((point, index) => ({ ...point, total: round(point.total), previous: comparable ? round(point.previous) : null, orders: orderSets[index].size }));
}

// ---------- Before / after ----------

export function dailyRevenue(lines: OrderLine[], window: Window, sku?: string) {
  const days = Math.max(1, (window.to.getTime() - window.from.getTime()) / DAY);
  const t = totals(sku ? lines.filter((line) => line.sku === sku) : lines, window);
  return { perDay: t.revenue / days, revenue: t.revenue, orders: t.orders, units: t.units, days };
}

/**
 * Whole days of data in the `limit` days from `from`. A day known only in part is left out: its morning
 * against whole days would read as a fall.
 */
const coveredDays = (from: Date, asOf: Date, limit: number) => Math.min(limit, Math.max(0, Math.floor((asOf.getTime() - from.getTime() + 1) / DAY)));
const daysFrom = (from: Date, days: number): Window => ({ from, to: new Date(from.getTime() + days * DAY) });
/** Days before an event that its effect is compared with. */
export const BASELINE_DAYS = 14;

/**
 * Compares a fixed-length window before an event with the time since (capped at the same length), both only
 * over whole days the data covers. `asOf` is the moment the data reaches, not today. When the data starts
 * inside the window before the event there is no "before": three known days are not fourteen.
 */
export function beforeAfter(lines: OrderLine[], at: Date, asOf: Date, sku?: string, lengthDays = BASELINE_DAYS) {
  const beforeStart = new Date(at.getTime() - lengthDays * DAY);
  const start = ordersStart(lines);
  const daysBefore = start && start <= beforeStart ? coveredDays(beforeStart, asOf, lengthDays) : 0;
  const daysAfter = start && start <= at ? coveredDays(at, asOf, lengthDays) : 0;
  const before = daysBefore ? dailyRevenue(lines, daysFrom(beforeStart, daysBefore), sku) : null;
  const after = daysAfter ? dailyRevenue(lines, daysFrom(at, daysAfter), sku) : null;
  return {
    beforePerDay: before ? round(before.perDay) : null,
    afterPerDay: after ? round(after.perDay) : null,
    changePct: before && after ? pctChange(after.perDay, before.perDay) : null,
    daysAfter,
  };
}

/** The orders beforeAfter and campaignImpact read, so only those are loaded. */
export const beforeAfterWindow = (at: Date): Window => ({ from: new Date(at.getTime() - BASELINE_DAYS * DAY), to: new Date(at.getTime() + BASELINE_DAYS * DAY) });
export const campaignWindow = (start: Date, end: Date): Window => ({ from: new Date(start.getTime() - BASELINE_DAYS * DAY), to: new Date(start.getTime() + 2 * campaignDays(start, end) * DAY) });
const campaignDays = (start: Date, end: Date) => Math.max(1, Math.ceil((end.getTime() - start.getTime()) / DAY));

/** Why a campaign has no estimate; the web app explains each one. The last three are about the partners' report. */
export type NoEstimate = "NO_ORDERS" | "SHORT_HISTORY" | "NO_SALES_BEFORE" | "NO_COVERED_DAYS" | "NO_PARTNER_REPORT" | "PARTNER_NOT_DAILY" | "PARTNER_GAPS";

/**
 * Sales before, during and after a campaign, each over the whole days the data covers. `start` is the
 * first moment of the first day, `end` any moment of the last one, `asOf` the moment the data reaches.
 * The estimate compares with the 14 days before the start; without them, or without sales in them, there
 * is no estimate and no confidence, only the figures that are known.
 */
export function campaignImpact(lines: OrderLine[], start: Date, end: Date, asOf: Date, overlapping: boolean) {
  const durationDays = campaignDays(start, end);
  const historyStart = ordersStart(lines);
  const baselineStart = new Date(start.getTime() - BASELINE_DAYS * DAY);
  const measure = (from: Date, plannedDays: number) => {
    if (!historyStart) return null;
    const begin = new Date(Math.max(from.getTime(), historyStart.getTime()));
    const days = coveredDays(begin, asOf, plannedDays - Math.round((begin.getTime() - from.getTime()) / DAY));
    return days > 0 ? dailyRevenue(lines, daysFrom(begin, days)) : null;
  };
  const baseline = measure(baselineStart, BASELINE_DAYS);
  const during = measure(start, durationDays);
  const after = measure(new Date(start.getTime() + durationDays * DAY), durationDays);
  const noEstimate: NoEstimate | null = !historyStart ? "NO_ORDERS"
    : historyStart > baselineStart ? "SHORT_HISTORY"
    : !during || !baseline ? "NO_COVERED_DAYS"
    : baseline.revenue <= 0 ? "NO_SALES_BEFORE"
    : null;
  const period = (label: string, value: ReturnType<typeof dailyRevenue> | null, plannedDays: number) => value && {
    label,
    gmv: round(value.revenue),
    orders: value.orders,
    units: round(value.units, 1),
    aov: value.orders ? round(value.revenue / value.orders, 2) : 0,
    growth: label === "BEFORE" ? 0 : noEstimate || !baseline ? null : pctChange(value.perDay, baseline.perDay),
    days: value.days,
    plannedDays,
    partial: value.days < plannedDays,
  };
  const periods = [period("BEFORE", baseline, BASELINE_DAYS), period("DURING", during, durationDays), period("AFTER", after, durationDays)].filter(Boolean) as Array<NonNullable<ReturnType<typeof period>>>;
  if (noEstimate || !baseline || !during) return { periods, baseline: null, incremental: null, confidence: null, confidenceBasis: undefined, noEstimate: noEstimate ?? undefined };
  const direction = Math.sign(during.perDay - baseline.perDay);
  const basis = scoreConfidence([
    check("enough_history", baseline.orders >= 10),
    check("campaign_finished", during.days === durationDays),
    check("no_overlap", !overlapping),
    check("trend_consistent", direction !== 0 && after !== null && Math.sign(after.perDay - baseline.perDay) === direction),
  ]);
  return { periods, baseline: round(baseline.revenue), incremental: round((during.perDay - baseline.perDay) * during.days), ...basis };
}

/**
 * How complete the numbers are, weighted by revenue: a missing cost price on a best-seller
 * matters more than on a product that sold once. Shown next to profit so it is clear when
 * profit is preliminary.
 */
export function dataCoverage(stats: SkuStats[], lines: OrderLine[]) {
  const sold = stats.filter((item) => item.revenue > 0);
  const total = sold.reduce((sum, item) => sum + item.revenue, 0);
  const share = (known: (item: SkuStats) => boolean) =>
    total > 0 ? Math.round((1000 * sold.filter(known).reduce((sum, item) => sum + item.revenue, 0)) / total) / 10 : null;
  let last: Date | null = null;
  for (const line of lines) if (!last || line.orderedAt > last) last = line.orderedAt;
  return {
    costCoveragePct: share((item) => item.costPrice !== null),
    stockCoveragePct: share((item) => item.stock !== null),
    lastOrderAt: last ? last.toISOString() : null,
  };
}

/**
 * Ad spend in the period that no product carries: rows without a SKU, or with one that is neither sold
 * nor in the catalog. The money is spent all the same, so the shop's total and profit count it.
 */
export function unattributedAdSpend(ads: AdLine[], stats: SkuStats[], now: Date, period: Period, compare: Compare): number {
  const { current } = windows(now, period, compare);
  const known = new Set(stats.map((item) => item.sku));
  return round(ads.reduce((sum, ad) => (known.has(ad.sku) || !adDayInWindow(ad.day, current) ? sum : sum + ad.spend), 0), 2);
}
