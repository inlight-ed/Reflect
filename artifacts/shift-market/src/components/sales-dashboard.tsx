import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { clearPartnerReport, getGetExternalMediaQueryKey, getGetPartnerReportQueryKey, isWorkspaceRefused, replacePartnerReport, useGetPartnerReport, WORKSPACE_HEADER, type PartnerReport, type PartnerReportState, type Workspace } from '@workspace/api-client-react';
import { FileSpreadsheet, ShieldCheck, Trash2, UploadCloud } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fill, formatDate, formatMonthYear, formatNumber, useI18n } from '@/lib/i18n';
import { axisTick, chartColors, formatMonthShort, gridProps, seriesColors, tooltipProps } from '@/lib/chart-theme';
import { chartSummaryParts } from '@/lib/chart-summary';
import { formatChange } from '@/lib/format';
import { ChartCard } from '@/components/chart-card';
import {
  OTHER_SERIES,
  parseSalesReport,
  readOldReport,
  reportTotals,
  reportView,
  TOTAL_SERIES,
  type ImportedSalesReport,
  type SalesPoint,
  type SalesReportView,
  type SalesSeries,
} from '@/lib/sales-report';
import { readDemoReport, useDemoPartnerReport } from '@/lib/demo-report';
import { Reveal, SectionTitle } from './common';
import { Button, Card, InlineStatus, SkeletonCard } from '@/components/ui';
import { BlockError, EmptyState, MissingValue } from '@/components/states';
import { HoldButton } from '@/components/motion';
import { useShownError } from '@/lib/query-state';
import { DEMO_REPORT_KEY, useSession } from '@/lib/session';
import { Delta, percentChange } from '@/components/delta';
import { KpiGrid, KpiTile } from '@/components/kpi';

/** Rounds up to a tidy axis maximum: 1 010 → 1 200, 87 → 90. */
function niceCeiling(value: number) {
  if (value <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(value)) / 5;
  return Math.ceil(value / step) * step;
}

/** The outcome of the last upload or removal: loaded (success), in progress or removed (info), failed (error). */
type Notice = { tone: 'success' | 'info' | 'error'; text: string } | null;

/** The partners' orders: the demo's example or file, or the report stored for the open workspace. */
export function SalesDashboard() {
  const { demo, workspace } = useSession();
  if (demo) return <DemoReport />;
  // Another workspace starts with its own report, message and offer.
  return workspace ? <WorkspaceReport key={workspace.id} workspace={workspace} /> : null;
}

/** The demo needs no sign-in: a file uploaded there stays in this tab and is never sent. */
function DemoReport() {
  const { t } = useI18n();
  const [report, setReport] = useState(readDemoReport);
  const example = useDemoPartnerReport();
  const error = useShownError(example);
  const [notice, setNotice] = useState<Notice>(null);
  const upload = async (file: File) => {
    // A new upload clears the last outcome, so its own result is shown (and announced) afresh.
    setNotice(null);
    try {
      const { fileName, uploadedAt, rowsProcessed, rows, skipped } = await parseSalesReport(file);
      const next = { fileName, uploadedAt, rowsProcessed, rows };
      setReport(next);
      try { window.sessionStorage.setItem(DEMO_REPORT_KEY, JSON.stringify(next)); } catch { /* keep in memory only */ }
      setNotice({ tone: 'success', text: loadedText(t, skipped) });
    } catch (error) {
      setNotice({ tone: 'error', text: failedText(t, error) });
    }
  };
  const clear = () => {
    setReport(null);
    try { window.sessionStorage.removeItem(DEMO_REPORT_KEY); } catch { /* nothing stored */ }
    setNotice({ tone: 'info', text: t('Загруженный отчёт удалён. Показаны демонстрационные данные.') });
  };
  const source = report ?? example.data?.report ?? null;
  const shown = useMemo(() => (source ? reportView(source) : null), [source]);
  if (!shown) return <ReportLoading error={error} onRetry={example.refetch} />;
  return <ReportBlock
    report={shown}
    uploaded={report !== null}
    onUpload={upload}
    clear={<Button variant="danger" icon={<Trash2 />} onClick={clear} data-testid="button-clear-sales-report">{t('Очистить')}</Button>}
    privacy={t('sales.privacy.demo')}
    notice={notice}
  />;
}

// Earlier versions kept the report in the browser under one key for every account and workspace.
const oldStorageKeys = ['shift-market-sales-report-v1', 'shift-market-sales-report-v2'];
let oldReport: { userId: string | undefined; report: PartnerReport } | null = null;

/**
 * Takes a report left by an earlier version out of the browser's storage. Nobody knows whose data it is,
 * so it is only held in memory until this person saves or discards it, and never passes to the next one.
 */
function takeOldReport(userId: string | undefined): PartnerReport | null {
  try {
    const saved = window.localStorage.getItem(oldStorageKeys[1]!);
    for (const key of oldStorageKeys) window.localStorage.removeItem(key);
    const report = saved ? readOldReport(saved) : null;
    if (report) oldReport = { userId, report };
  } catch {
    // Storage can be unavailable (private mode); nothing was saved then.
  }
  if (oldReport?.userId !== userId) oldReport = null;
  return oldReport?.report ?? null;
}

/** The report stored on the server for this workspace: every colleague sees the same one. */
function WorkspaceReport({ workspace }: { workspace: Workspace }) {
  const { t } = useI18n();
  const { canEdit, session, refresh } = useSession();
  const queryClient = useQueryClient();
  const queryKey = [...getGetPartnerReportQueryKey(), workspace.id];
  const query = useGetPartnerReport(undefined, { query: { queryKey } });
  const error = useShownError(query);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);
  const [old, setOld] = useState(() => (canEdit ? takeOldReport(session?.user?.id) : null));
  const stored = query.data?.report ?? null;
  const report = useMemo(() => (stored ? reportView(stored) : null), [stored]);
  // Reading a file takes time: it goes to the workspace it was started in, even if another is opened meanwhile.
  const request = { headers: { [WORKSPACE_HEADER]: workspace.id } };

  const change = async (action: () => Promise<{ state: PartnerReportState; text: string; tone: 'success' | 'info' }>) => {
    if (saving) return false;
    setSaving(true);
    setNotice(null);
    try {
      const { state, text, tone } = await action();
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, state);
      // The effect of a brand's campaigns is measured by this report.
      void queryClient.invalidateQueries({ queryKey: getGetExternalMediaQueryKey() });
      setNotice({ tone, text });
      return true;
    } catch (failure) {
      if (isWorkspaceRefused(failure)) void refresh();
      setNotice({ tone: 'error', text: failedText(t, failure) });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const store = async ({ fileName, rowsProcessed, rows }: PartnerReport): Promise<PartnerReportState> => {
    setNotice({ tone: 'info', text: t('sales.saving') });
    try {
      return { report: await replacePartnerReport({ fileName, rowsProcessed, rows }, request) };
    } catch (failure) {
      if (isWorkspaceRefused(failure)) throw failure;
      throw new Error('sales.error.save', { cause: failure });
    }
  };
  const upload = (file: File) => change(async () => {
    const parsed: ImportedSalesReport = await parseSalesReport(file);
    return { state: await store(parsed), text: loadedText(t, parsed.skipped), tone: 'success' };
  });
  const clear = () => change(async () => {
    await clearPartnerReport(request).catch((failure: unknown) => { throw isWorkspaceRefused(failure) ? failure : new Error('sales.error.clear', { cause: failure }); });
    return { state: { report: null }, text: t('sales.removed'), tone: 'info' };
  });
  const forgetOld = () => { oldReport = null; setOld(null); };
  const saveOld = async (found: PartnerReport) => {
    if (await change(async () => ({ state: await store(found), text: t('sales.old.saved'), tone: 'success' }))) forgetOld();
  };

  if (!query.data) return <ReportLoading error={error} onRetry={query.refetch} />;
  return <>
    {error ? <BlockError error={error} onRetry={query.refetch} what={t('Динамика заказов бренда')} stale refreshing={query.isFetching} testId="sales-report-error" /> : null}
    {old && <InlineStatus tone="warning" className="sales-report-old" testId="old-sales-report" action={<div className="report-actions">
      <Button size="sm" variant="secondary" disabled={saving} onClick={() => void saveOld(old)} data-testid="button-old-report-save">{t('sales.old.save')}</Button>
      <HoldButton size="sm" disabled={saving} description={t('sales.old.discard.confirm')} onConfirm={() => { forgetOld(); setNotice({ tone: 'info', text: t('sales.old.discarded') }); }} testId="button-old-report-discard">{t('sales.old.discard')}</HoldButton>
    </div>}>{fill(t(report ? 'sales.old.replace' : 'sales.old.offer'), { file: old.fileName, workspace: workspace.name })}</InlineStatus>}
    <ReportBlock
      report={report}
      uploaded
      onUpload={canEdit ? upload : undefined}
      busy={saving}
      clear={canEdit && <HoldButton disabled={saving} description={t('sales.clear.confirm')} onConfirm={() => void clear()} testId="button-clear-sales-report"><Trash2 size={14} aria-hidden /> {t('Очистить')}</HoldButton>}
      privacy={t('sales.privacy.workspace')}
      notice={notice}
    />
  </>;
}

/** The report before its first answer: an outline, or what went wrong. */
function ReportLoading({ error, onRetry }: { error: unknown; onRetry: () => unknown }) {
  const { t } = useI18n();
  return <section id="sales-report" data-testid="sales-dashboard" aria-busy={!error}>
      {error ? <BlockError error={error} onRetry={onRetry} what={t('Динамика заказов бренда')} testId="sales-report-error" /> : <><span className="visually-hidden" role="status">{t('Loading…')}</span><SkeletonCard height={300} /></>}
    </section>;
}

type Translate = ReturnType<typeof useI18n>['t'];
const loadedText = (t: Translate, skipped: number) => [t('Отчёт загружен. Диаграммы построены по вашим данным.'), skipped > 0 && fill(t('sales.skipped'), { count: skipped })].filter(Boolean).join(' ');
const failedText = (t: Translate, error: unknown) => (error instanceof Error && !isWorkspaceRefused(error) ? t(error.message) : t('Не удалось обработать отчёт. Проверьте формат файла.'));

/** The report itself: the same block for the demo and for a workspace. `uploaded` is false for the demo's example. */
function ReportBlock({ report: activeReport, uploaded, onUpload, busy = false, clear, privacy, notice }: {
  report: SalesReportView | null;
  uploaded: boolean;
  /** Left out for someone who may only read. */
  onUpload?: (file: File) => Promise<unknown>;
  busy?: boolean;
  clear: ReactNode;
  privacy: string;
  notice: Notice;
}) {
  const { locale, t } = useI18n();
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === '#sales-report') sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const upload = onUpload && <>
    <label className="rf-button rf-button--secondary upload-button" htmlFor="sales-report-upload" aria-disabled={busy || undefined}><UploadCloud aria-hidden />{t('Загрузить отчёт')}</label>
    <input id="sales-report-upload" type="file" accept=".csv,.xlsx,.xls" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void onUpload(file); event.currentTarget.value = ''; }} data-testid="input-sales-report" />
  </>;
  const status = notice && <InlineStatus tone={notice.tone} className="sales-report-status" testId="status-sales-report">{notice.text}</InlineStatus>;

  if (!activeReport) {
    return <section id="sales-report" ref={sectionRef} data-testid="sales-dashboard">
      <Card padding="none">
        <EmptyState label="partner report" icon={<FileSpreadsheet size={24} aria-hidden />} title={t('sales.empty.title')} hint={t('sales.empty.hint')} action={<div className="report-actions">{upload}</div>} />
      </Card>
      {status}
    </section>;
  }

  // Rows by day are named by their day: "Aug 26" thirty times over would tell nothing.
  const byDay = activeReport.points.some((point, index, all) => index > 0 && point.period.slice(0, 7) === all[index - 1]!.period.slice(0, 7));
  const periodName = (period: string) => (byDay ? formatDate(period, locale) : formatMonthYear(period, locale));
  const periodTick = (period: string) => (byDay ? formatDate(period, locale) : formatMonthShort(period, locale));
  const firstPeriod = activeReport.points[0]?.period;
  const lastPeriod = activeReport.points.at(-1)?.period;
  const totals = reportTotals(activeReport);
  const growth = percentChange(totals?.orders, totals?.previous);
  const seriesLabel = (series: SalesSeries) => series.label === TOTAL_SERIES ? t('Всего') : series.label === OTHER_SERIES ? t('Прочие') : uploaded ? series.label : t(series.label);
  const hasBreakdown = !(activeReport.series.length === 1 && activeReport.series[0].label === TOTAL_SERIES);
  // A partner keeps its colour across reports and orderings (by name, not by position in the file).
  const colors = seriesColors(activeReport.series.map((series) => series.label));
  const seriesMax = niceCeiling(Math.max(0, ...activeReport.points.flatMap((point) => activeReport.series.map((series) => Number(point[series.key] ?? 0)))));

  return <>
    <section className="sales-dashboard" id="sales-report" ref={sectionRef} data-testid="sales-dashboard">
      <div className="sales-dashboard-head">
        <div>
          <h2>{t('Динамика заказов бренда')}</h2>
          {/* Source and months under the heading, never a caption above it (DESIGN.md). The report
              names its own months (analytics-ui 2.6). */}
          <p className="block-scope" data-testid="sales-report-scope">{[t(uploaded ? 'sales.source.uploaded' : 'sales.source.demo'), firstPeriod && lastPeriod ? fill(t('sales.scope'), { from: formatMonthYear(firstPeriod, locale), to: formatMonthYear(lastPeriod, locale) }) : null].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="report-actions">
          {upload}
          {uploaded && clear}
        </div>
      </div>
      <Reveal className="report-reveal" label={t('О файле')} meta={activeReport.fileName} testId="reveal-report">
        <p className="report-note">{t('Главная диаграмма суммирует заказы по дистрибьюторам за каждый период.')}</p>
        <div className="report-meta">
          <span><FileSpreadsheet size={13} /> {activeReport.fileName}</span>
          <span>{formatNumber(activeReport.rowsProcessed, locale)} {t('строк обработано')}</span>
          <span>{uploaded ? t('Источник: загруженный файл') : t('Источник: демонстрационный отчёт')}</span>
          {uploaded && <span>{fill(t('sales.uploadedAt'), { date: formatDate(activeReport.uploadedAt, locale) })}</span>}
          <span className="privacy-note"><ShieldCheck size={13} /> {privacy}</span>
        </div>
      </Reveal>
      {status}
      <KpiGrid columns={3} className="sales-summary-strip">
        <KpiTile size="sm" label={totals?.days ? fill(t('sales.lastDays'), { days: totals.days }) : t('Заказы за последний период')} value={totals?.orders === undefined ? null : formatNumber(totals.orders, locale)} note={totals?.days ? `${formatDate(totals.from, locale)} – ${formatDate(totals.to, locale)}` : undefined} valueTestId="sales-summary-orders" />
        <KpiTile size="sm" label={totals?.days ? fill(t('sales.changeDays'), { days: totals.days }) : t('Динамика к прошлому периоду')} value={<Delta pct={growth} testId="sales-summary-change" />} />
        <KpiTile size="sm" label={t('Периодов в отчёте')} value={formatNumber(activeReport.points.length, locale)} />
      </KpiGrid>
      <ChartCard
        bare
        className="brand-orders-chart-card"
        testId="brand-orders-chart"
        title={t('Динамика заказов бренда')}
        summary={chartSummaryParts(activeReport.points.map((point) => ({ label: periodName(point.period), value: point.total })), { value: (value) => formatNumber(value, locale), change: (pct) => formatChange(pct, locale) })}
        rows={activeReport.points}
        rowKey={(point) => point.period}
        columns={[
          { key: 'period', label: t('Период'), render: (point) => periodName(point.period) },
          { key: 'total', label: t('Всего'), numeric: true, render: (point) => formatNumber(point.total, locale) },
          ...(hasBreakdown ? activeReport.series.map((series) => ({ key: series.key, label: seriesLabel(series), numeric: true, render: (point: SalesPoint) => (point[series.key] == null ? '' : formatNumber(Number(point[series.key]), locale)) })) : []),
        ]}
        single={<KpiTile size="sm" label={periodName(activeReport.points[0]?.period ?? '')} value={activeReport.points[0] ? formatNumber(activeReport.points[0].total, locale) : null} />}
      >
        <div className="brand-orders-chart">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={activeReport.points} margin={{ top: 12, right: 20, left: 0, bottom: 0 }}>
              <defs><linearGradient id="brand-orders-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={chartColors.accent} stopOpacity={0.14} /><stop offset="100%" stopColor={chartColors.accent} stopOpacity={0.02} /></linearGradient></defs>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="period" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} tickFormatter={(period) => periodTick(String(period))} />
              <YAxis tick={axisTick} axisLine={false} tickLine={false} width={52} tickFormatter={(value) => formatNumber(Number(value), locale)} />
              <Tooltip {...tooltipProps} labelFormatter={(period) => periodName(String(period))} formatter={(value) => [formatNumber(Number(value), locale), t('Заказы')]} />
              <Area type="monotone" dataKey="total" name={t('Заказы бренда')} stroke={chartColors.accent} strokeWidth={2.5} fill="url(#brand-orders-gradient)" dot={activeReport.points.length > 40 ? false : { r: 3, fill: chartColors.accent, strokeWidth: 0 }} activeDot={{ r: 5, fill: chartColors.accent, stroke: chartColors.surface, strokeWidth: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>
    </section>
    {hasBreakdown ? <>
      <SectionTitle title={t('Динамика по дистрибьюторам')} note={t('заказы по каждому партнёру')} />
      <div className="distributor-chart-grid">
        {activeReport.series.map((series) => <SeriesChart key={series.key} series={series} latest={totals?.series[series.key]?.orders} previous={totals?.series[series.key]?.previous} label={seriesLabel(series)} data={activeReport.points} color={colors[series.label]} max={seriesMax} periodName={periodName} periodTick={periodTick} />)}
      </div>
    </> : <p className="section-note standalone" data-testid="status-no-breakdown">{t('В отчёте нет разбивки по дистрибьюторам, показан только общий итог.')}</p>}
  </>;
}

/**
 * Small multiples share one vertical scale, so a partner with 480 orders does not look as big as one
 * with 1 010. The header carries the latest value and its change, which the line alone cannot show.
 */
function SeriesChart({ series, latest, previous, label, data, color, max, periodName, periodTick }: { series: SalesSeries; latest: number | undefined; previous: number | undefined; label: string; data: SalesPoint[]; color: string; max: number; periodName: (period: string) => string; periodTick: (period: string) => string }) {
  const { locale, t } = useI18n();
  // A period without a row for this partner is a gap in the line and a dash here, not a fall to zero.
  const change = percentChange(latest, previous);
  const summary = chartSummaryParts(data.map((point) => ({ label: periodName(point.period), value: point[series.key] == null ? null : Number(point[series.key]) })), { value: (value) => formatNumber(value, locale), change: (pct) => formatChange(pct, locale) });
  const sentence = summary ? fill(t('chart.summary'), { title: label, from: summary.from, to: summary.to, last: summary.last, change: summary.change ? fill(t('chart.summary.change'), { change: summary.change }) : '', min: summary.min, minAt: summary.minAt, max: summary.max, maxAt: summary.maxAt }) : label;
  return <section className="distributor-chart" data-testid={`chart-distributor-${label.toLowerCase().replace(/\s/g, '-')}`}>
    <div className="distributor-chart-head">
      <div><span className="chart-color" style={{ background: color }} /><strong>{label}</strong></div>
      <span><b>{latest === undefined ? <MissingValue reason="notProvided" /> : formatNumber(latest, locale)}</b> {t('заказов')}{change !== null && <em><Delta pct={change} /></em>}</span>
    </div>
    {/* A small multiple: its picture is named by its one-line summary; the brand chart's table holds every point. */}
    <div role="img" aria-label={sentence}>
    <ResponsiveContainer width="100%" height={168}>
      <LineChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="period" tick={{ ...axisTick, fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={14} tickFormatter={(period) => periodTick(String(period))} />
        <YAxis tick={{ ...axisTick, fontSize: 10 }} axisLine={false} tickLine={false} width={40} domain={[0, max]} tickCount={3} tickFormatter={(value) => formatNumber(Number(value), locale)} />
        <Tooltip {...tooltipProps} contentStyle={{ ...tooltipProps.contentStyle, fontSize: 11 }} labelFormatter={(period) => periodName(String(period))} formatter={(value) => [formatNumber(Number(value), locale), t('Заказы')]} />
        <Line type="monotone" dataKey={series.key} name={label} stroke={color} strokeWidth={2.2} dot={false} activeDot={{ r: 4, fill: color, stroke: chartColors.surface, strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
    </div>
  </section>;
}
