import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { demoRefreshedAt, demoToday } from "../lib/demo-clock";
import { accountTotals } from "../lib/demo-products";
import { demoPartnerReport } from "../lib/demo-partner-report";
import { getBrandDemoMedia, getDashboard, getExternalMedia } from "../lib/shift-market";

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

describe("the demo's campaigns agree with the calendar and with each other", () => {
  it("has an AFTER period only for a campaign with as many full days behind it as it lasted", async () => {
    const { campaigns, impacts } = await getExternalMedia();
    const measured = impacts.filter((impact) => impact.periods.some((period) => period.label === "AFTER"));
    assert.ok(measured.length, "the before / during / after story is what the demo shows");
    for (const impact of measured) {
      const campaign = campaigns.find((item) => item.id === impact.campaignId)!;
      assert.equal(campaign.status, "COMPLETE");
      const length = days(campaign.startDate, campaign.endDate) + 1;
      assert.ok(days(campaign.endDate, demoToday()) > length, `${campaign.name} ended ${campaign.endDate}, today is ${demoToday()}`);
      assert.equal(impact.confidenceBasis.signals.find((signal) => signal.key === "campaign_finished")?.met, true);
    }
  });

  it("keeps one campaign active, and no other campaign inside the measured one's windows", async () => {
    const { campaigns, impacts } = await getExternalMedia();
    assert.ok(campaigns.some((campaign) => campaign.status === "ACTIVE"));
    const measured = campaigns.find((campaign) => campaign.id === impacts[0]!.campaignId)!;
    const length = days(measured.startDate, measured.endDate) + 1;
    for (const other of campaigns.filter((campaign) => campaign.id !== measured.id)) {
      const clear = days(measured.endDate, other.startDate) > length || days(other.endDate, measured.startDate) > length;
      assert.ok(clear, `${other.name} overlaps the windows of ${measured.name}`);
    }
  });

  it("has figures that follow from one another and fit the shop's 30-day totals", async () => {
    const { impacts, selectedImpact, insight } = await getExternalMedia();
    const [before, during, after] = impacts[0]!.periods;
    assert.equal(impacts[0]!.baseline, before!.gmv);
    assert.equal(impacts[0]!.incremental, during!.gmv - before!.gmv);
    for (const period of impacts[0]!.periods) {
      assert.equal(period.aov, Math.round(period.gmv / period.orders));
      assert.equal(period.growth, Math.round((1000 * (period.gmv - before!.gmv)) / before!.gmv) / 10);
    }
    // During and after are 28 of the 30 days behind the shop's totals.
    for (const [part, total] of [[during!.gmv + after!.gmv, accountTotals.revenue], [during!.orders + after!.orders, accountTotals.orders]] as const) {
      assert.ok(Math.abs(part / total - 28 / 30) < 0.02, `${part} of ${total}`);
    }
    assert.deepEqual(selectedImpact!.periods, impacts[0]!.periods);
    assert.equal(selectedImpact!.incremental, impacts[0]!.incremental);
    assert.equal(insight.impact, `+₸${impacts[0]!.incremental / 1000}K estimated incremental sales`);
    for (const value of [before!.gmv, during!.gmv]) assert.ok(insight.body.includes(`₸${(value / 1e6).toFixed(2)}M`));
    assert.ok(insight.body.includes(`${after!.growth}%`));
  });

  it("lists only events of the last 7 days, as its label says, and starts the active campaign on its day", async () => {
    const { timeline } = getDashboard();
    const oldest = Date.parse(demoRefreshedAt()) - 7 * DAY;
    for (const event of timeline) assert.ok(Date.parse(event.date) >= oldest, `${event.label}: ${event.date}`);
    const active = (await getExternalMedia()).campaigns.find((campaign) => campaign.status === "ACTIVE")!;
    const start = timeline.find((event) => event.kind === "MEDIA")!;
    assert.equal(start.date.slice(0, 10), active.startDate);
    assert.ok(start.detail.includes(active.name));
    assert.ok(start.detail.includes(`₸${active.budget / 1000}K`));
  });
});

describe("the brand demo counts everything from one partners' report", () => {
  const { rows, uploadedAt } = demoPartnerReport();
  const sum = (from: string, to: string) => rows.filter((row) => row.day >= from && row.day <= to).reduce((total, row) => total + row.orders, 0);
  const shift = (day: string, by: number) => new Date(Date.parse(day) + by * DAY).toISOString().slice(0, 10);

  it("has every day of every chain, up to the day before the snapshot", () => {
    const partners = new Set(rows.map((row) => row.partner));
    const calendar = new Set(rows.map((row) => row.day));
    assert.equal(rows.length, partners.size * calendar.size);
    const last = [...calendar].at(-1)!;
    assert.equal(days(last, demoToday()), 1);
    assert.equal(uploadedAt, demoRefreshedAt());
    assert.ok(calendar.size >= 60, "the overview compares 30 days with the 30 before");
  });

  it("measures the campaign by the same rows, in orders and never in money", () => {
    const { campaigns, impacts, effectSource } = getBrandDemoMedia();
    assert.equal(effectSource, "PARTNER_REPORT");
    const [impact] = impacts;
    const campaign = campaigns.find((item) => item.id === impact!.campaignId)!;
    const effect = impact!.partnerOrders!;
    const [before, during, after] = effect.periods;
    assert.deepEqual(effect.leftOut, []);
    assert.equal(before!.orders, sum(shift(campaign.startDate, -14), shift(campaign.startDate, -1)));
    assert.equal(during!.orders, sum(campaign.startDate, campaign.endDate));
    assert.equal(after!.orders, sum(shift(campaign.endDate, 1), shift(campaign.endDate, 14)));
    assert.equal(effect.incremental, during!.orders - before!.orders);
    assert.ok(effect.incremental > 0 && after!.perDay > before!.perDay && after!.perDay < during!.perDay);
    assert.deepEqual([impact!.periods, impact!.incremental], [[], null]);
  });
});
