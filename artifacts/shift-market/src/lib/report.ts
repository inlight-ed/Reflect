/**
 * The workspace report (F2, docs/product-roadmap.md): what each section has and what it lacks.
 * One agency client is one workspace (owner decision 21.12.2026), so the report covers the whole
 * workspace for the chosen period. Plain logic, so it can be tested without a browser.
 */
import type { AdvertisingOverview, CampaignImpact, DashboardOverview, ExternalCampaign, ExternalMediaOverview, FeedbackItem, MediaPlansOverview } from '@workspace/api-client-react';

export type ReportSection = 'sales' | 'ads' | 'media' | 'plans' | 'outcomes';

export type ReportInput = {
  dashboard?: DashboardOverview;
  advertising?: AdvertisingOverview;
  external?: ExternalMediaOverview;
  /** Undefined for a guest: media plans need an account. */
  plans?: MediaPlansOverview;
  outcomes?: FeedbackItem[];
  signedIn: boolean;
};

/** Sections with nothing to show, in report order. A section still loading or failed is not "missing". */
export function missingSections({ dashboard, advertising, external, plans, outcomes, signedIn }: ReportInput): ReportSection[] {
  const missing: ReportSection[] = [];
  if (dashboard && (dashboard.mode === 'EMPTY' || !(dashboard.metrics ?? []).length)) missing.push('sales');
  if (advertising && (advertising.mode === 'EMPTY' || !(advertising.primaryMetrics ?? []).length)) missing.push('ads');
  if (external && !(external.campaigns ?? []).length) missing.push('media');
  if (signedIn && plans && !(plans.plans ?? []).length) missing.push('plans');
  if (outcomes && !outcomes.length) missing.push('outcomes');
  return missing;
}

export type CampaignRow = { campaign: ExternalCampaign; impact: CampaignImpact | null };

/** Campaigns with their estimated effect, newest start first; a campaign without an estimate keeps a null impact. */
export function campaignRows(external?: ExternalMediaOverview): CampaignRow[] {
  const impacts = new Map((external?.impacts ?? []).map((impact) => [impact.campaignId, impact]));
  return [...(external?.campaigns ?? [])]
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .map((campaign) => ({ campaign, impact: impacts.get(campaign.id) ?? null }));
}

/** Sum of the estimated extra GMV over campaigns that have an estimate; null when none has one. */
export function totalIncremental(rows: CampaignRow[]): number | null {
  const withImpact = rows.filter((row) => row.impact);
  return withImpact.length ? withImpact.reduce((sum, row) => sum + (row.impact?.incremental ?? 0), 0) : null;
}
