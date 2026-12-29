import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AdvertisingOverview, DashboardOverview, ExternalMediaOverview, MediaPlansOverview } from '@workspace/api-client-react';
import { campaignRows, estimatesOverlap, extraEffect, missingSections, reportRange, totalIncremental } from '../lib/report';

const dashboard = (mode: DashboardOverview['mode'], metrics = 1) => ({ mode, metrics: Array.from({ length: metrics }, () => ({ label: 'GMV', value: '1' })) }) as unknown as DashboardOverview;
const ads = (mode: AdvertisingOverview['mode'], metrics = 1) => ({ mode, primaryMetrics: Array.from({ length: metrics }, () => ({ label: 'SPEND', value: '1' })) }) as unknown as AdvertisingOverview;
const campaign = (id: string, startDate: string, budget = 100) => ({ id, name: id, channel: 'Meta', startDate, endDate: startDate, budget, objective: '', status: 'COMPLETE' });
const external = (campaigns: ReturnType<typeof campaign>[], impacts: Array<{ campaignId: string; incremental: number | null }> = []) =>
  ({ campaigns, impacts: impacts.map((impact) => ({ ...impact, periods: [], baseline: 0, confidence: 70, confidenceBasis: {} })) }) as unknown as ExternalMediaOverview;
const plans = (count: number) => ({ plans: Array.from({ length: count }, (_, i) => ({ id: String(i) })), benchmarks: [] }) as unknown as MediaPlansOverview;

describe('missingSections', () => {
  it('names every empty section, in report order', () => {
    assert.deepEqual(
      missingSections({ dashboard: dashboard('EMPTY', 0), advertising: ads('EMPTY', 0), external: external([]), plans: plans(0), outcomes: [], signedIn: true }),
      ['sales', 'ads', 'media', 'plans', 'outcomes'],
    );
  });

  it('says nothing about a section that is still loading or failed', () => {
    assert.deepEqual(missingSections({ signedIn: true }), []);
  });

  it('does not ask a guest for media plans', () => {
    assert.deepEqual(missingSections({ dashboard: dashboard('DEMO'), advertising: ads('DEMO'), external: external([campaign('a', '2026-08-01')]), signedIn: false }), []);
  });

  it('treats an answer without figures as missing even when the mode is not EMPTY', () => {
    assert.deepEqual(missingSections({ dashboard: dashboard('USER', 0), advertising: ads('USER'), signedIn: true }), ['sales']);
  });
});

describe('campaignRows and totalIncremental', () => {
  it('puts the newest campaign first and keeps campaigns without an estimate', () => {
    const rows = campaignRows(external([campaign('old', '2026-07-01'), campaign('new', '2026-08-10')], [{ campaignId: 'new', incremental: 390_000 }]));
    assert.deepEqual(rows.map((row) => row.campaign.id), ['new', 'old']);
    assert.equal(rows[0]?.impact?.incremental, 390_000);
    assert.equal(rows[1]?.impact, null);
  });

  it('sums only estimated effects and is null when there are none', () => {
    const both = campaignRows(external([campaign('a', '2026-08-01'), campaign('b', '2026-08-02')], [{ campaignId: 'a', incremental: 100 }, { campaignId: 'b', incremental: 50 }]));
    assert.equal(totalIncremental(both), 150);
    assert.equal(totalIncremental(campaignRows(external([campaign('a', '2026-08-01')]))), null);
    assert.equal(totalIncremental([]), null);
  });

  it('has no total when estimated campaigns share a day: one uplift would be counted twice', () => {
    const long = { ...campaign('a', '2026-08-01'), endDate: '2026-08-10' };
    const both = campaignRows(external([long, campaign('b', '2026-08-10')], [{ campaignId: 'a', incremental: 100 }, { campaignId: 'b', incremental: 100 }]));
    assert.equal(estimatesOverlap(both), true);
    assert.equal(totalIncremental(both), null);
    // An overlap with a campaign that has no estimate adds nothing twice.
    const one = campaignRows(external([long, campaign('b', '2026-08-10')], [{ campaignId: 'a', incremental: -100 }]));
    assert.equal(estimatesOverlap(one), false);
    assert.equal(totalIncremental(one), -100);
  });

  it('does not count a campaign whose estimate could not be made', () => {
    const rows = campaignRows(external([campaign('a', '2026-08-01'), campaign('b', '2026-08-05')], [{ campaignId: 'a', incremental: null }, { campaignId: 'b', incremental: 50 }]));
    assert.equal(totalIncremental(rows), 50);
    assert.equal(totalIncremental(rows.filter((row) => row.campaign.id === 'a')), null);
  });

  it('keeps to campaigns that ran in the report period, in the list and in "missing"', () => {
    const range = reportRange(30, '2026-08-18T20:30:00Z'); // 19 August in Almaty
    assert.deepEqual(range, { from: '2026-07-21', to: '2026-08-19' });
    const spring = campaign('spring', '2026-04-01');
    const edge = { ...campaign('edge', '2026-07-01'), endDate: '2026-07-21' };
    const later = campaign('later', '2026-08-20');
    assert.deepEqual(campaignRows(external([spring, edge, later]), range).map((row) => row.campaign.id), ['edge']);
    assert.deepEqual(missingSections({ external: external([spring, later]), range, signedIn: true }), ['media']);
    const demo = { ...external([spring]), mode: 'DEMO' } as ExternalMediaOverview;
    assert.equal(campaignRows(demo, range).length, 1);
  });

  it('adds up orders the same way when the effect comes from the partners report', () => {
    const base = external([campaign('a', '2026-08-01'), campaign('b', '2026-08-05')], [{ campaignId: 'a', incremental: null }, { campaignId: 'b', incremental: null }]);
    const impacts = base.impacts!.map((impact, index) => ({ ...impact, partnerOrders: { incremental: index ? -20 : 50 } }));
    const rows = campaignRows({ ...base, impacts } as unknown as ExternalMediaOverview);
    assert.deepEqual(rows.map((row) => extraEffect(row.impact)), [-20, 50]);
    assert.equal(totalIncremental(rows), 30);
    assert.equal(extraEffect(null), null);
  });
});
