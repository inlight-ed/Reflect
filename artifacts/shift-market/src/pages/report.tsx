import { useGetAdvertising, useGetDashboard, useGetExternalMedia, useGetMediaPlans, useListFeedback } from '@workspace/api-client-react';
import { Link2, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { Delta, percentChange } from '@/components/delta';
import { OTHER_SERIES, reportTotals, reportView, TOTAL_SERIES } from '@/lib/sales-report';
import { Button, Card, InlineStatus } from '@/components/ui';
import { MetricCards, PageFrame, PageHead, SectionTitle, demoSource } from '@/components/common';
import { DataSourceBadge } from '@/components/data-trust';
import { BlockError, EmptyState, MissingValue, PageSkeleton } from '@/components/states';
import { KpiGrid, KpiTile } from '@/components/kpi';
import { Outcomes, PeriodBar, UnattributedAdsNote } from '@/components/seller';
import { fill, formatCurrency, formatDate, formatNumber, useI18n } from '@/lib/i18n';
import { usePeriod } from '@/lib/period';
import { readDemoReport, useDemoParams, useDemoPartnerReport } from '@/lib/demo-report';
import { useSession } from '@/lib/session';
import { campaignRows, estimatesOverlap, extraEffect, missingSections, reportRange, totalIncremental, type ReportSection } from '@/lib/report';

/**
 * The report a workspace hands to its client (F2-1, docs/product-roadmap.md): sales, Kaspi ads, external
 * campaigns with their estimated effect, media plans and recommendation outcomes for one period.
 * One agency client is one workspace, so the report covers the whole workspace. Every block says its
 * source; estimates are marked; a section without data says so instead of disappearing.
 */
export default function ReportPage() {
  const { locale, t } = useI18n();
  const { signedIn, canEdit } = useSession();
  const { params } = usePeriod();
  const periodParams = signedIn ? params : undefined;
  const dashboard = useGetDashboard(periodParams);
  const advertising = useGetAdvertising(periodParams);
  const external = useGetExternalMedia(useDemoParams());
  const plans = useGetMediaPlans(undefined, { query: { enabled: signedIn } as never });
  const outcomes = useListFeedback({ query: { enabled: signedIn } as never });

  // The brand demo has no store of its own: its sales are the partners' orders, the same rows as on its overview.
  const brandDemo = Boolean(useDemoParams());

  if (!dashboard.data && dashboard.isLoading) return <PageSkeleton />;

  const seller = dashboard.data?.mode === 'USER';
  const days = dashboard.data?.period ?? Number(params.period);
  const compare = (dashboard.data?.compare ?? params.compare) === 'year' ? 'report.compare.year' : 'report.compare.previous';
  const range = reportRange(days, dashboard.data?.dataAsOf);
  const missing = missingSections({ dashboard: brandDemo ? undefined : dashboard.data, advertising: brandDemo ? undefined : advertising.data, external: external.data, plans: plans.data, outcomes: outcomes.data, range, signedIn });
  const rows = campaignRows(external.data, range);
  const incremental = totalIncremental(rows);
  // A brand without its own orders: the effect is a number of orders from the partners' report, not money.
  const inOrders = external.data?.effectSource === 'PARTNER_REPORT';
  const effectLabel = t(inOrders ? 'media.partners.incremental' : 'Дополнительный GMV');
  const effect = (value: number) => (inOrders ? formatNumber(value, locale) : formatCurrency(value, locale));
  const missingNote: Record<ReportSection, string> = {
    sales: t('report.missing.sales'), ads: t('report.missing.ads'), media: t(external.data?.campaigns?.length ? 'report.missing.mediaPeriod' : 'report.missing.media'), plans: t('report.missing.plans'), outcomes: t('report.missing.outcomes'),
  };

  return (
    <PageFrame className="report-page">
      <PageHead
        title="report.title"
        subtitle="report.subtitle"
        source={dashboard.data?.source ?? demoSource}
        mode={dashboard.data?.mode}
        dataAsOf={dashboard.data?.dataAsOf}
        action={<div className="report-actions">{seller && <PeriodBar />}{canEdit && <ShareLink period={params.period} compare={params.compare} />}<Button variant="secondary" size="sm" icon={<Printer />} onClick={() => window.print()} data-testid="report-print">{t('report.print')}</Button></div>}
      />
      <p className="report-period" data-testid="report-period">{fill(t('report.period'), { days })} · {t(dashboard.data?.comparisonAvailable === false ? 'compare.unavailable' : compare)}</p>

      {missing.length > 0 && (
        <InlineStatus tone="info" title={t('report.missing.title')} announce="none" testId="report-missing"
          action={canEdit ? <Link href="/data" data-print="hide" className="rf-button rf-button--secondary rf-button--sm">{t('report.missing.fix')}</Link> : undefined}>
          <ul className="report-missing-list">{missing.map((section) => <li key={section} data-testid={`report-missing-${section}`}>{missingNote[section]}</li>)}</ul>
        </InlineStatus>
      )}

      {/* A section with no data is listed above and not drawn as an empty heading. */}
      {brandDemo && <PartnerOrders days={days} />}

      {!brandDemo && !missing.includes('sales') && <section aria-labelledby="report-sales" data-testid="report-sales">
        <SectionTitle title={<span id="report-sales">{t('report.sales')}</span>} note={dashboard.data ? <DataSourceBadge source={dashboard.data.source ?? demoSource} testId="report-sales-source" /> : undefined} />
        {dashboard.error && !dashboard.data
          ? <BlockError error={dashboard.error} onRetry={dashboard.refetch} what={t('report.sales')} />
          : <MetricCards metrics={dashboard.data?.metrics ?? []} />}
      </section>}

      {!brandDemo && !missing.includes('ads') && <section aria-labelledby="report-ads" data-testid="report-ads">
        <SectionTitle title={<span id="report-ads">{t('report.ads')}</span>} note={advertising.data ? <DataSourceBadge source={advertising.data.source} testId="report-ads-source" /> : undefined} />
        {advertising.error && !advertising.data
          ? <BlockError error={advertising.error} onRetry={advertising.refetch} what={t('report.ads')} />
          : advertising.data && <><MetricCards metrics={advertising.data.primaryMetrics ?? []} /><UnattributedAdsNote spend={advertising.data.unattributedSpend} /></>}
      </section>}

      {!missing.includes('media') && <section aria-labelledby="report-media" data-testid="report-media">
        <SectionTitle title={<span id="report-media">{t('report.media')}</span>} note={external.data ? <DataSourceBadge source={external.data.source} testId="report-media-source" /> : undefined} />
        {external.error && !external.data
          ? <BlockError error={external.error} onRetry={external.refetch} what={t('report.media')} />
          : rows.length > 0 && <>
            <KpiGrid columns={3}>
              <KpiTile size="sm" label={t('report.media.campaigns')} value={String(rows.length)} />
              <KpiTile size="sm" label={effectLabel} value={incremental === null ? null : effect(incremental)} missing="notCalculable" valueTone={(incremental ?? 0) < 0 ? 'negative' : undefined} estimated={incremental !== null} note={estimatesOverlap(rows) ? t('report.media.overlap') : undefined} testId="report-media-incremental" />
              <KpiTile size="sm" label={t('report.media.budget')} value={formatCurrency(rows.reduce((sum, row) => sum + row.campaign.budget, 0), locale)} />
            </KpiGrid>
            {inOrders && <p className="section-note standalone" data-testid="report-media-partners">{t('report.media.partners')}</p>}
            <Card padding="none" className="report-table">
              <div className="table-wrap table-scroll">
                <table className="data-table" data-testid="report-media-table">
                  <thead><tr><th className="col-wrap">{t('Кампания')}</th><th>{t('Канал')}</th><th>{t('Даты')}</th><th className="num">{t('Бюджет')}</th><th className="num">{effectLabel}</th><th className="num">{t('report.confidence')}</th></tr></thead>
                  <tbody>{rows.map(({ campaign, impact }) => { const extra = extraEffect(impact); return (
                    <tr key={campaign.id}>
                      <td className="col-wrap">{campaign.name}</td>
                      <td>{t(campaign.channel)}</td>
                      <td>{formatDate(campaign.startDate, locale)} – {formatDate(campaign.endDate, locale)}</td>
                      <td className="num">{formatCurrency(campaign.budget, locale)}</td>
                      <td className="num">{extra !== null
                        ? <>{effect(extra)} <span className="report-estimate">{t('metric.estimated')}</span></>
                        : <><MissingValue reason="notCalculable" />{impact?.noEstimate && <span className="table-sub">{t(`media.noEstimate.short.${impact.noEstimate}`)}</span>}</>}</td>
                      <td className="num">{typeof impact?.confidence === 'number' ? `${impact.confidence}%` : <MissingValue reason="notCalculable" />}</td>
                    </tr>
                  ); })}</tbody>
                </table>
              </div>
            </Card>
          </>}
      </section>}

      {!missing.includes('plans') && <section aria-labelledby="report-plans" data-testid="report-plans">
        <SectionTitle title={<span id="report-plans">{t('report.plans')}</span>} note={signedIn ? t('report.plans.note') : undefined} />
        {!signedIn
          ? <Card padding="default"><EmptyState label="media plans" message={t('report.plans.signin')} /></Card>
          : plans.error && !plans.data
            ? <BlockError error={plans.error} onRetry={plans.refetch} what={t('report.plans')} />
            : (plans.data?.plans ?? []).length > 0 && (
              <Card padding="none" className="report-table">
                <div className="table-wrap table-scroll">
                  <table className="data-table" data-testid="report-plans-table">
                    <thead><tr><th className="col-wrap">{t('report.plans.plan')}</th><th>{t('report.plans.client')}</th><th className="num">{t('report.plans.placements')}</th><th className="num">{t('report.plans.fact')}</th></tr></thead>
                    <tbody>{(plans.data?.plans ?? []).map((plan) => (
                      <tr key={plan.id}>
                        <td className="col-wrap"><Link href={`/media-plans/${plan.id}`}>{plan.title}</Link></td>
                        <td>{plan.client}</td>
                        <td className="num">{plan.placements}</td>
                        <td className="num">{fill(t('report.plans.factOf'), { done: plan.withFact, total: plan.placements })}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </Card>
            )}
      </section>}

      {/* Outcomes are an account's own marks; a guest has none to show. */}
      {signedIn && <section data-testid="report-outcomes"><Outcomes /></section>}
    </PageFrame>
  );
}

/** The brand demo's sales: orders by partner over the report's period, from the same rows as the overview. */
function PartnerOrders({ days }: { days: number }) {
  const { locale, t } = useI18n();
  const example = useDemoPartnerReport();
  const [uploaded] = useState(readDemoReport);
  const source = uploaded ?? example.data?.report ?? null;
  const view = useMemo(() => (source ? reportView(source) : null), [source]);
  const totals = view && reportTotals(view, days);
  const name = (label: string) => (label === TOTAL_SERIES ? t('Всего') : label === OTHER_SERIES ? t('Прочие') : uploaded ? label : t(label));
  const orders = (value: number | undefined) => (value === undefined ? <MissingValue reason="notProvided" /> : formatNumber(value, locale));
  return <section aria-labelledby="report-partners" data-testid="report-partners">
    <SectionTitle title={<span id="report-partners">{t('report.partners')}</span>} note={<DataSourceBadge source={demoSource} testId="report-partners-source" />} />
    {!view || !totals
      ? example.error ? <BlockError error={example.error} onRetry={example.refetch} what={t('report.partners')} /> : <Card padding="default"><span role="status">{t('Loading…')}</span></Card>
      : <Card padding="none" className="report-table">
        <div className="table-wrap table-scroll">
          <table className="data-table" data-testid="report-partners-table">
            <thead><tr><th className="col-wrap">{t('report.partner')}</th><th className="num">{t('Заказы')}</th><th className="num">{t('Динамика к прошлому периоду')}</th></tr></thead>
            <tbody>
              {view.series.length > 1 && view.series.map((series) => <tr key={series.key}>
                <td className="col-wrap">{name(series.label)}</td>
                <td className="num">{orders(totals.series[series.key]?.orders)}</td>
                <td className="num"><Delta pct={percentChange(totals.series[series.key]?.orders, totals.series[series.key]?.previous)} /></td>
              </tr>)}
              <tr data-testid="report-partners-total">
                <td className="col-wrap"><strong>{t('Всего')}</strong></td>
                <td className="num"><strong>{orders(totals.orders)}</strong></td>
                <td className="num"><Delta pct={percentChange(totals.orders, totals.previous)} /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>}
  </section>;
}

/**
 * The link an agency sends its client: the report for the period on screen. The client, a viewer of
 * this workspace, sees only the report after signing in.
 */
function ShareLink({ period, compare }: { period: string; compare: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const url = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/report?period=${period}&compare=${compare}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied('copied'); } catch { setCopied('failed'); }
  };
  return (
    <span className="report-share">
      <Button variant="secondary" size="sm" icon={<Link2 />} onClick={() => void copy()} data-testid="report-share">{t('report.share')}</Button>
      {copied === 'copied' && <InlineStatus tone="success" compact testId="report-share-status">{t('report.share.copied')}</InlineStatus>}
      {copied === 'failed' && <InlineStatus tone="error" compact testId="report-share-error">{fill(t('report.share.failed'), { url })}</InlineStatus>}
    </span>
  );
}
