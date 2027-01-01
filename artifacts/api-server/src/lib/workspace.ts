import { count, desc, eq, max, min } from "drizzle-orm";
/**
 * Builds page payloads from a signed-in seller's own data, in the same shape as the demo
 * endpoints, so the web app renders both. Text that depends on numbers is sent as
 * translation keys + params; the browser localises it.
 */
import { randomUUID } from "node:crypto";
import type { CampaignImpact } from "@workspace/api-zod";
import { getIntegration } from "./integrations/store";
import {
  almatyDay,
  dataCoverage,
  beforeAfter,
  beforeAfterWindow,
  campaignImpact,
  campaignWindow,
  DEFAULT_COMMISSION_PCT,
  hasComparison,
  ordersEnd,
  overviewMetrics,
  recommendations,
  revenueSeries,
  skuStats,
  unattributedAdSpend,
  windows,
  type Compare,
  type OrderLine,
  type Period,
  type SkuStats,
} from "./analytics";
import { database } from "./database";
import { attentionItems } from "./attention";
import { dataIssues } from "./data-quality";
import { partnerCampaignImpact } from "./partner-impact";
import { getPartnerReport } from "./partner-report";
import { lastOrders, loadOrders, loadUserData, recentImports, type UserData } from "./user-data";

const SOURCE = "USER DATA" as const;

export function parsePeriod(value: unknown): Period {
  return value === "7" ? 7 : value === "90" ? 90 : 30;
}
export function parseCompare(value: unknown): Compare {
  return value === "year" ? "year" : "previous";
}

async function feedbackRows(workspaceId: string) {
  const { db, feedbackTable } = await database();
  return db.select().from(feedbackTable).where(eq(feedbackTable.workspaceId, workspaceId)).orderBy(desc(feedbackTable.createdAt)).limit(100);
}

async function campaignRows(workspaceId: string) {
  const { db, externalCampaignsTable } = await database();
  return db.select().from(externalCampaignsTable).where(eq(externalCampaignsTable.workspaceId, workspaceId)).orderBy(desc(externalCampaignsTable.createdAt)).limit(200);
}

function assumptions(data: UserData, stats: SkuStats[]) {
  const sold = stats.filter((s) => s.revenue > 0);
  return {
    commissionAssumed: sold.some((s) => s.commissionAssumed),
    defaultCommissionPct: DEFAULT_COMMISSION_PCT,
    missingCosts: sold.filter((s) => s.costPrice === null).length,
    missingStock: sold.filter((s) => s.stock === null).length,
    productCount: data.catalog.length,
    ...dataCoverage(stats, data.lines),
  };
}

function summaryInsight(metrics: ReturnType<typeof overviewMetrics>, actions: ReturnType<typeof recommendations>, period: Period) {
  const revenue = metrics[0];
  const change = revenue.changePct;
  const top = actions[0];
  const confidence = actions.length ? Math.round(actions.reduce((sum, action) => sum + action.confidence, 0) / actions.length) : 50;
  // Under 1% either way reads as "flat": "grew 0%" sounds like news when nothing changed.
  const title = change === null ? "summary.title.noComparison" : Math.abs(change) < 1 ? "summary.title.flat" : change > 0 ? "summary.title.up" : "summary.title.down";
  return {
    eyebrow: "summary.eyebrow",
    title,
    body: top ? "summary.body.top" : "summary.body.none",
    titleKey: title,
    bodyKey: top ? "summary.body.top" : "summary.body.none",
    params: { change: change === null ? 0 : Math.abs(change), period, object: top?.object ?? "", actions: actions.length },
    confidence,
    impact: "summary.impact",
    impactAmount: actions.reduce((sum, action) => sum + action.impactAmount, 0),
    severity: (change !== null && change < -10 ? "HIGH" : "MEDIUM") as "HIGH" | "MEDIUM",
  };
}

/**
 * The moment the seller's data reaches. A file covers orders up to its last line; a Kaspi API sync
 * covers everything up to the moment it ran. Analysing up to "now" instead would count the days
 * after an export as days with no sales: the revenue line would drop to zero and sales would look
 * like they collapsed. With the API connected the moment keeps moving, so a real drop still shows.
 */
export async function dataAsOf(workspaceId: string, data: { lines: OrderLine[] }, now = new Date()) {
  const kaspi = await getIntegration(workspaceId, "KASPI_API").catch(() => undefined);
  const synced = typeof kaspi?.meta?.completeThrough === "string" ? new Date(kaspi.meta.completeThrough).getTime() : 0;
  const end = Math.max(ordersEnd(data.lines)?.getTime() ?? 0, synced);
  return new Date(Math.min(now.getTime(), end || now.getTime()));
}

/** The moment the data reaches, without loading the orders before its last day. */
export const reachedAt = async (workspaceId: string, now?: Date) => dataAsOf(workspaceId, { lines: await lastOrders(workspaceId) }, now);

/** The seller's data for one period and the period it is compared with. */
export async function loadPeriod(workspaceId: string, period: Period, compare: Compare) {
  const now = await reachedAt(workspaceId);
  const { current, comparison } = windows(now, period, compare);
  return { data: await loadUserData(workspaceId, [comparison, current]), now };
}

export async function userDashboard(workspaceId: string, period: Period, compare: Compare) {
  const { data, now } = await loadPeriod(workspaceId, period, compare);
  const stats = skuStats(data.lines, data.catalog, data.ads, now, period, compare);
  const actions = recommendations(stats, now);
  const feedback = await feedbackRows(workspaceId);
  const verdictByKey = new Map(feedback.map((row) => [row.actionKey, row.verdict]));
  const metrics = overviewMetrics(data.lines, stats, now, period, compare, unattributedAdSpend(data.ads, stats, now, period, compare));
  const forecast = stats
    .filter((s) => s.coverDays !== null && s.stock !== null && s.velocity > 0 && s.coverDays < 60)
    .sort((a, b) => (a.coverDays ?? 0) - (b.coverDays ?? 0))
    .slice(0, 8)
    .map((s) => ({ sku: s.sku, name: s.name, stock: s.stock ?? 0, velocity: s.velocity, coverDays: s.coverDays ?? 0, stockoutDate: s.stockoutDate ?? "", reorderQty: s.reorderQty ?? 0, leadTimeDays: s.leadTimeDays }));
  const timeline = [
    ...data.imports.slice(0, 6).map((item) => ({ id: `import-${item.id}`, date: item.createdAt.toISOString(), label: `timeline.import.${item.kind.toLowerCase()}`, kind: "IMPORT" as const, detail: `${item.fileName ?? item.source} · ${item.rows}` })),
    ...feedback.slice(0, 6).map((row) => ({ id: `feedback-${row.id}`, date: row.createdAt.toISOString(), label: `timeline.feedback.${row.verdict.toLowerCase()}`, kind: "FEEDBACK" as const, detail: row.object })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);

  return {
    mode: data.hasOrders ? ("USER" as const) : ("EMPTY" as const),
    source: SOURCE,
    refreshedAt: (data.imports[0]?.createdAt ?? now).toISOString(),
    dataAsOf: data.hasOrders ? now.toISOString() : undefined,
    period,
    compare,
    comparisonAvailable: data.hasOrders ? hasComparison(data.lines, now, period, compare) : undefined,
    summary: summaryInsight(metrics, actions, period),
    metrics,
    actions: actions.map((action) => ({
      type: action.type,
      key: action.key,
      sku: action.sku,
      object: action.object,
      signal: action.reasonKey,
      explanation: action.reasonKey,
      recommendation: action.recommendationKey,
      reasonKey: action.reasonKey,
      recommendationKey: action.recommendationKey,
      params: action.params,
      impact: "action.impact",
      impactAmount: action.impactAmount,
      confidence: action.confidence,
      confidenceBasis: action.confidenceBasis,
      ...(verdictByKey.has(action.key) ? { verdict: verdictByKey.get(action.key) as "WORKED" | "NOT_WORKED" | "TOO_EARLY" } : {}),
    })),
    timeline,
    series: revenueSeries(data.lines, now, period, compare),
    forecast,
    assumptions: assumptions(data, stats),
  };
}

export async function userProducts(workspaceId: string, period: Period, compare: Compare) {
  const { data, now } = await loadPeriod(workspaceId, period, compare);
  const stats = skuStats(data.lines, data.catalog, data.ads, now, period, compare);
  const count = (label: string) => stats.filter((s) => s.opportunity === label).length;
  return {
    mode: data.hasOrders ? ("USER" as const) : ("EMPTY" as const),
    source: SOURCE,
    refreshedAt: (data.imports[0]?.createdAt ?? new Date()).toISOString(),
    comparisonAvailable: data.hasOrders ? hasComparison(data.lines, now, period, compare) : undefined,
    products: stats.map((s) => ({
      sku: s.sku,
      name: s.name,
      category: s.category ?? "—",
      revenue: s.revenue,
      orders: s.orders,
      units: s.units,
      aov: s.avgPrice ?? 0,
      avgPrice: s.avgPrice,
      spend: s.adSpend,
      adSpend: s.adSpend,
      roas: s.roas,
      breakevenRoas: s.breakevenRoas,
      stock: s.stock,
      stockCoverDays: s.coverDays,
      stockoutDate: s.stockoutDate,
      reorderQty: s.reorderQty,
      leadTimeDays: s.leadTimeDays,
      velocity: s.velocity,
      price: s.avgPrice ?? 0,
      trendPct: s.trendPct,
      trend: s.trendPct ?? 0,
      costPrice: s.costPrice,
      unitMargin: s.unitMargin,
      marginPct: s.marginPct,
      commissionAssumed: s.commissionAssumed,
      commissionPct: s.commissionPct,
      logisticsCost: s.logisticsCost,
      otherCost: s.otherCost,
      netProfit: s.netProfit,
      missingCosts: s.missingCosts,
      kaspiCode: s.kaspiCode,
      opportunity: s.opportunity,
    })),
    // Freshness is judged against today, not the data date: stale stock is stale now.
    dataIssues: data.hasOrders ? dataIssues(stats, data.catalog, data.lines, new Date()) : [],
    matrix: [
      { label: "SCALE", count: count("SCALE"), description: "matrix.scale" },
      { label: "FIX", count: count("FIX"), description: "matrix.fix" },
      { label: "DEFEND", count: count("DEFEND"), description: "matrix.defend" },
      { label: "STOP", count: count("STOP"), description: "matrix.stop" },
      { label: "WATCH", count: count("WATCH"), description: "matrix.watch" },
    ],
  };
}

/** Everything that crossed a threshold for this seller, most serious and costly first. */
export async function userAttention(workspaceId: string, period: Period, compare: Compare) {
  const { data, now } = await loadPeriod(workspaceId, period, compare);
  if (!data.hasOrders) return { mode: "EMPTY" as const, refreshedAt: new Date().toISOString(), items: [], high: 0, medium: 0 };
  const stats = skuStats(data.lines, data.catalog, data.ads, now, period, compare);
  const shop = { revenue: stats.reduce((sum, s) => sum + s.revenue, 0), previousRevenue: stats.reduce((sum, s) => sum + s.previousRevenue, 0) };
  const items = attentionItems(stats, dataIssues(stats, data.catalog, data.lines, new Date()), shop);
  return {
    mode: "USER" as const,
    refreshedAt: (data.imports[0]?.createdAt ?? new Date()).toISOString(),
    comparisonAvailable: hasComparison(data.lines, now, period, compare),
    items,
    high: items.filter((item) => item.severity === "HIGH").length,
    medium: items.filter((item) => item.severity === "MEDIUM").length,
  };
}

export async function userAdvertising(workspaceId: string, period: Period, compare: Compare) {
  const { data, now } = await loadPeriod(workspaceId, period, compare);
  const stats = skuStats(data.lines, data.catalog, data.ads, now, period, compare);
  const unattributedSpend = unattributedAdSpend(data.ads, stats, now, period, compare);
  return advertisingSummary(stats, unattributedSpend);
}

export function advertisingSummary(stats: SkuStats[], unattributedSpend: number) {
  const withAds = stats.filter((s) => s.adSpend > 0).sort((a, b) => b.adSpend - a.adSpend);
  const spend = withAds.reduce((sum, s) => sum + s.adSpend, 0);
  const revenue = withAds.reduce((sum, s) => sum + s.revenue, 0);
  const losing = withAds.filter((s) => s.adVerdict === "loss");
  const metric = (label: string, amount: number, unit: "CURRENCY" | "MULTIPLIER") => ({ label, value: String(amount), amount, unit, change: "—", changePct: null, positive: true });
  const unknown = withAds.filter((s) => s.adVerdict === "unknown").length;
  const noneAttributed = !withAds.length && unattributedSpend > 0;
  const title = noneAttributed ? "ads.signal.unattributed" : losing.length ? "ads.signal.losing" : unknown || !withAds.length ? "ads.signal.incomplete" : unattributedSpend > 0 ? "ads.signal.partial" : "ads.signal.ok";
  const body = noneAttributed || title === "ads.signal.partial" ? "ads.signal.unattributedBody" : unknown ? "ads.signal.unknownBody" : "ads.signal.body";
  return {
    mode: withAds.length || unattributedSpend > 0 ? ("USER" as const) : ("EMPTY" as const),
    source: SOURCE,
    refreshedAt: new Date().toISOString(),
    // The spend is all of it. ROAS compares the advertised products' revenue with their own spend only:
    // spend tied to no product has no revenue to compare with, and the page says it is left out.
    primaryMetrics: [
      metric("metric.adSpend", Math.round(spend + unattributedSpend), "CURRENCY"),
      ...(spend > 0 ? [metric("metric.adRevenue", Math.round(revenue), "CURRENCY"), metric("ROAS", Math.round((revenue / spend) * 100) / 100, "MULTIPLIER")] : []),
    ],
    unattributedSpend,
    secondaryMetrics: [],
    signal: {
      eyebrow: "ads.signal.eyebrow",
      title,
      body,
      titleKey: title,
      bodyKey: body,
      params: { count: losing.length, total: withAds.length, unknown },
      confidence: withAds.length ? 70 : 50,
      impact: "—",
      severity: (losing.length ? "HIGH" : "LOW") as "HIGH" | "LOW",
    },
    placements: [],
    channels: [],
    activities: [],
    skuAds: withAds.map((s) => ({ sku: s.sku, name: s.name, verdict: s.adVerdict, spend: s.adSpend, revenue: s.revenue, roas: s.roas, breakevenRoas: s.breakevenRoas })),
  };
}

/** `brand`: a BRAND workspace. Without orders of its own, its campaigns are measured by the partners' report, in orders. */
export async function userExternalMedia(workspaceId: string, brand = false) {
  const campaigns = await campaignRows(workspaceId);
  const now = new Date();
  // The status follows today; the figures only the days the data covers.
  const asOf = await reachedAt(workspaceId, now);
  const today = almatyDay(now);
  const status = (start: string, end: string) => (start > today ? "PLANNED" : end < today ? "COMPLETE" : "ACTIVE");
  const started = campaigns.filter((c) => c.startDate <= today).map((campaign) => ({
    campaign,
    start: new Date(`${campaign.startDate}T00:00:00+05:00`),
    end: new Date(`${campaign.endDate}T23:59:59+05:00`),
  }));
  // Even without campaigns this holds the first order, when there is one.
  const lines = await loadOrders(workspaceId, started.map(({ start, end }) => campaignWindow(start, end)));
  const byPartners = brand && !lines.length;
  const report = byPartners ? await getPartnerReport(workspaceId) : null;
  const impacts = started.map(({ campaign, start, end }): CampaignImpact => {
    const overlapping = campaigns.some((other) => other.id !== campaign.id && other.startDate <= campaign.endDate && other.endDate >= campaign.startDate);
    if (byPartners) return { campaignId: campaign.id, ...partnerCampaignImpact(report, campaign.startDate, campaign.endDate, overlapping) };
    return { campaignId: campaign.id, ...campaignImpact(lines, start, end, asOf, overlapping) };
  });
  const [title, body] = byPartners ? ["media.signal.titlePartners", "media.signal.bodyPartners"] : ["media.signal.title", "media.signal.body"];
  const scores = impacts.flatMap((item) => (item.confidence === null ? [] : [item.confidence]));
  return {
    mode: campaigns.length ? ("USER" as const) : ("EMPTY" as const),
    source: SOURCE,
    refreshedAt: now.toISOString(),
    campaigns: campaigns.map(({ id, name, channel, startDate, endDate, budget, objective }) => ({ id, name, channel, startDate, endDate, budget, objective, status: status(startDate, endDate) })),
    impacts,
    effectSource: byPartners ? ("PARTNER_REPORT" as const) : ("OWN_ORDERS" as const),
    insight: {
      eyebrow: "media.signal.eyebrow",
      title,
      body,
      titleKey: title,
      bodyKey: body,
      confidence: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
      impact: "—",
      severity: "MEDIUM" as const,
    },
  };
}

export async function createUserCampaign(workspaceId: string, input: { name: string; channel: string; startDate: string; endDate: string; budget: number; objective: string }) {
  const { db, externalCampaignsTable } = await database();
  const [{ value }] = await db.select({ value: count() }).from(externalCampaignsTable).where(eq(externalCampaignsTable.workspaceId, workspaceId));
  if (value >= 500) throw new Error("LIMIT");
  const campaign = { id: `campaign-${randomUUID()}`, workspaceId, ...input };
  await db.insert(externalCampaignsTable).values(campaign);
  const today = almatyDay(new Date());
  return { ...input, id: campaign.id, status: input.startDate > today ? "PLANNED" : input.endDate < today ? "COMPLETE" : "ACTIVE" };
}

export async function createFeedback(workspaceId: string, input: { actionKey: string; actionType: string; sku?: string; object: string; verdict: "WORKED" | "NOT_WORKED" | "TOO_EARLY" }) {
  const { db, feedbackTable } = await database();
  const now = new Date();
  const baseline = beforeAfter(await loadOrders(workspaceId, [beforeAfterWindow(now)], input.sku), now, await reachedAt(workspaceId, now), input.sku);
  const row = { id: randomUUID(), workspaceId, actionKey: input.actionKey, actionType: input.actionType, sku: input.sku ?? null, object: input.object, verdict: input.verdict, baseline };
  await db.insert(feedbackTable).values(row);
  return { ...row, createdAt: now.toISOString(), beforePerDay: baseline.beforePerDay, afterPerDay: null, changePct: null, daysAfter: 0 };
}

export async function listUserFeedback(workspaceId: string) {
  const rows = await feedbackRows(workspaceId);
  const [lines, asOf] = await Promise.all([loadOrders(workspaceId, rows.map((row) => beforeAfterWindow(row.createdAt))), reachedAt(workspaceId)]);
  return rows.map((row) => {
    const result = beforeAfter(lines, row.createdAt, asOf, row.sku ?? undefined);
    return { id: row.id, actionKey: row.actionKey, actionType: row.actionType, sku: row.sku, object: row.object, verdict: row.verdict as "WORKED" | "NOT_WORKED" | "TOO_EARLY", createdAt: row.createdAt.toISOString(), ...result };
  });
}

export async function dataStatus(workspaceId: string) {
  const { db, ordersTable, productsTable, adSpendTable } = await database();
  const [[orders], [products], [ads], imports] = await Promise.all([
    db.select({ value: count(), first: min(ordersTable.orderedAt), last: max(ordersTable.orderedAt) }).from(ordersTable).where(eq(ordersTable.workspaceId, workspaceId)),
    db.select({ value: count() }).from(productsTable).where(eq(productsTable.workspaceId, workspaceId)),
    db.select({ value: count() }).from(adSpendTable).where(eq(adSpendTable.workspaceId, workspaceId)),
    recentImports(workspaceId),
  ]);
  return {
    orders: orders.value,
    products: products.value,
    ads: ads.value,
    firstOrderAt: orders.first ? new Date(orders.first).toISOString() : null,
    lastOrderAt: orders.last ? new Date(orders.last).toISOString() : null,
    imports: imports.map((item) => ({ ...item, kind: item.kind as "ORDERS" | "PRODUCTS" | "ADS", createdAt: item.createdAt.toISOString() })),
  };
}
