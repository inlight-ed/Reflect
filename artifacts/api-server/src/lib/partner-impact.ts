/**
 * Campaign impact for a brand without orders of its own, from its partners' report. The rules are those of
 * campaignImpact (14 days before, whole days only, the same confidence signals), but the figures are order
 * counts, never money, and they need care with what the file does not say:
 *
 *  - only daily rows are used. A week or a month does not line up with a campaign, and its number is never
 *    spread over days;
 *  - a day is covered for a partner when the file has a row for that partner and day. Zero counts as covered,
 *    a missing row does not: it means "not known", never "no orders";
 *  - a partner is counted only when each of the 14 days before the start and each measured day of the campaign
 *    is covered. The same partners are compared before and during, so one that joined, left or skipped days
 *    does not read as growth or as a fall. The others are named in `leftOut`;
 *  - the measured days of the campaign end with the last day of the report. The day of the upload is not
 *    whole yet and is left out;
 *  - the time after the campaign is measured up to the first day that a counted partner does not cover.
 */
import type { CampaignImpact, PartnerImpactPeriod } from "@workspace/api-zod";
import { almatyDay, BASELINE_DAYS, pctChange, round, type NoEstimate } from "./analytics";
import { scoreConfidence } from "./confidence";
import type { PartnerReport } from "./partner-report";

const DAY = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;
/** The small partners an earlier version of the app added up: nobody knows which of them a day covers. */
const POOLED = "__other__";

type PartnerDays = Map<number, number>;

/** Most of the partner's rows follow each other day by day; weeks and months do not. */
function isDaily(days: PartnerDays) {
  const sorted = [...days.keys()].sort((a, b) => a - b);
  const nextDay = sorted.filter((day, index) => index > 0 && day - sorted[index - 1]! === 1).length;
  return sorted.length > 1 && nextDay * 2 > sorted.length - 1;
}

/** `startDay` and `endDay` are the campaign's first and last calendar days, YYYY-MM-DD. */
export function partnerCampaignImpact(report: PartnerReport | null, startDay: string, endDay: string, overlapping: boolean): Omit<CampaignImpact, "campaignId"> {
  const none = (noEstimate: NoEstimate) => ({ periods: [], baseline: null, incremental: null, confidence: null, noEstimate });
  const partners = new Map<string, PartnerDays>();
  for (const { day, partner, orders } of report?.rows ?? []) {
    if (partner !== POOLED) partners.set(partner, (partners.get(partner) ?? new Map<number, number>()).set(dayNumber(day), orders));
  }
  if (!report || !partners.size) return none("NO_PARTNER_REPORT");
  if (![...partners.values()].some(isDaily)) return none("PARTNER_NOT_DAILY");

  const start = dayNumber(startDay);
  const planned = dayNumber(endDay) - start + 1;
  const from = start - BASELINE_DAYS;
  let first = Infinity;
  let last = -Infinity;
  for (const days of partners.values()) for (const day of days.keys()) {
    first = Math.min(first, day);
    last = Math.max(last, day);
  }
  last = Math.min(last, dayNumber(almatyDay(new Date(report.uploadedAt))) - 1);
  if (first > from) return none("SHORT_HISTORY");
  const duringDays = Math.min(planned, last - start + 1);
  if (duringDays <= 0) return none("NO_COVERED_DAYS");

  const covers = (days: PartnerDays, begin: number, count: number) => Array.from({ length: count }, (_, index) => begin + index).every((day) => days.has(day));
  const measured = BASELINE_DAYS + duringDays;
  const counted = [...partners].filter(([, days]) => covers(days, from, measured));
  if (!counted.length) return none("PARTNER_GAPS");
  const names = new Set(counted.map(([name]) => name));
  const leftOut = [...partners].filter(([name, days]) => !names.has(name) && [...days.keys()].some((day) => day >= from && day < from + measured)).map(([name]) => name);

  const sum = (begin: number, count: number) => {
    let orders = 0;
    for (const [, days] of counted) for (let day = begin; day < begin + count; day += 1) orders += days.get(day)!;
    return { orders, days: count, perDay: orders / count };
  };
  const baseline = sum(from, BASELINE_DAYS);
  if (baseline.orders <= 0) return none("NO_SALES_BEFORE");
  const during = sum(start, duringDays);
  const afterStart = start + planned;
  let afterDays = 0;
  while (afterDays < planned && afterStart + afterDays <= last && counted.every(([, days]) => days.has(afterStart + afterDays))) afterDays += 1;
  const after = afterDays ? sum(afterStart, afterDays) : null;

  const period = (label: PartnerImpactPeriod["label"], value: ReturnType<typeof sum>, plannedDays: number): PartnerImpactPeriod => ({
    label,
    orders: round(value.orders),
    perDay: round(value.perDay, 1),
    growth: label === "BEFORE" ? 0 : pctChange(value.perDay, baseline.perDay),
    days: value.days,
    plannedDays,
    partial: value.days < plannedDays,
  });
  const direction = Math.sign(during.perDay - baseline.perDay);
  const basis = scoreConfidence([
    { key: "enough_history", met: baseline.orders >= 10 },
    { key: "campaign_finished", met: duringDays === planned },
    { key: "no_overlap", met: !overlapping },
    { key: "trend_consistent", met: direction !== 0 && after !== null && Math.sign(after.perDay - baseline.perDay) === direction },
  ]);
  return {
    // The money fields stay empty: a partners' report holds no money.
    periods: [],
    baseline: null,
    incremental: null,
    ...basis,
    partnerOrders: {
      fileName: report.fileName,
      partners: [...names],
      leftOut,
      periods: [period("BEFORE", baseline, BASELINE_DAYS), period("DURING", during, planned), ...(after ? [period("AFTER", after, planned)] : [])],
      baseline: round(baseline.orders),
      incremental: round((during.perDay - baseline.perDay) * during.days),
    },
  };
}
