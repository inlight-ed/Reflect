/**
 * The workspace report (F2, docs/product-roadmap.md): what each section has and what it lacks.
 * One agency client is one workspace (owner decision 21.12.2026), so the report covers the whole
 * workspace for the chosen period. Plain logic, so it can be tested without a browser.
 */
import type { AdvertisingOverview, CampaignImpact, DashboardOverview, ExternalCampaign, ExternalMediaOverview, FeedbackItem, MediaPlansOverview } from '@workspace/api-client-react';

export type ReportSection = 'sales' | 'ads' | 'media' | 'plans' | 'outcomes';

/** First and last calendar day of the report, YYYY-MM-DD in Almaty. */
export type ReportRange = { from: string; to: string };

/** The last `days` calendar days ending on the day the data reaches, or today when there is no data. */
export function reportRange(days: number, dataAsOf?: string, now = Date.now()): ReportRange {
  const end = (dataAsOf ? Date.parse(dataAsOf) - 1 : now) + 5 * 3_600_000;
  const day = (time: number) => new Date(time).toISOString().slice(0, 10);
  return { from: day(end - (days - 1) * 86_400_000), to: day(end) };
}

export type ReportInput = {
  dashboard?: DashboardOverview;
  advertising?: AdvertisingOverview;
  external?: ExternalMediaOverview;
  /** Undefined for a guest: media plans need an account. */
  plans?: MediaPlansOverview;
  outcomes?: FeedbackItem[];
  /** The report's days; without them every campaign counts. */
  range?: ReportRange;
  signedIn: boolean;
};

/** Sections with nothing to show, in report order. A section still loading or failed is not "missing". */
export function missingSections({ dashboard, advertising, external, plans, outcomes, range, signedIn }: ReportInput): ReportSection[] {
  const missing: ReportSection[] = [];
  if (dashboard && (dashboard.mode === 'EMPTY' || !(dashboard.metrics ?? []).length)) missing.push('sales');
  if (advertising && (advertising.mode === 'EMPTY' || !(advertising.primaryMetrics ?? []).length)) missing.push('ads');
  if (external && !campaignRows(external, range).length) missing.push('media');
  if (signedIn && plans && !(plans.plans ?? []).length) missing.push('plans');
  if (outcomes && !outcomes.length) missing.push('outcomes');
  return missing;
}

export type CampaignRow = { campaign: ExternalCampaign; impact: CampaignImpact | null };

/**
 * Campaigns that ran on at least one day of the report, with their estimated effect, newest start first; a
 * campaign without an estimate keeps a null impact. The demo is one fixed story and keeps all its campaigns.
 */
export function campaignRows(external?: ExternalMediaOverview, range?: ReportRange): CampaignRow[] {
  const impacts = new Map((external?.impacts ?? []).map((impact) => [impact.campaignId, impact]));
  return (external?.campaigns ?? [])
    .filter((campaign) => !range || external?.mode === 'DEMO' || (campaign.startDate <= range.to && campaign.endDate >= range.from))
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .map((campaign) => ({ campaign, impact: impacts.get(campaign.id) ?? null }));
}

/**
 * The estimated extra sales of a campaign: tenge from the workspace's own orders, or a number of orders from
 * the partners' report (effectSource says which for the whole answer, so the two are never mixed).
 */
export const extraEffect = (impact?: CampaignImpact | null): number | null => impact?.partnerOrders?.incremental ?? impact?.incremental ?? null;

const estimated = (rows: CampaignRow[]) => rows.filter((row) => extraEffect(row.impact) !== null);

/** True when two estimated campaigns share a day: both estimates then hold the same extra sales. */
export function estimatesOverlap(rows: CampaignRow[]): boolean {
  const list = estimated(rows);
  return list.some((a, index) => list.slice(index + 1).some((b) => a.campaign.startDate <= b.campaign.endDate && b.campaign.startDate <= a.campaign.endDate));
}

/**
 * Sum of the estimated extra GMV (or orders, see extraEffect) over campaigns that have an estimate; null when none has one, and when they
 * overlap in time, because the sum would count the same sales twice.
 */
export function totalIncremental(rows: CampaignRow[]): number | null {
  const list = estimated(rows);
  if (!list.length || estimatesOverlap(rows)) return null;
  return list.reduce((sum, row) => sum + (extraEffect(row.impact) ?? 0), 0);
}
