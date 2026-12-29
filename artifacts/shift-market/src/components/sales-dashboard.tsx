import { useEffect, useRef, useState } from 'react';
import { FileSpreadsheet, ShieldCheck, Trash2, UploadCloud } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fill, formatMonthYear, formatNumber, useI18n } from '@/lib/i18n';
import { axisTick, chartColors, formatMonthShort, gridProps, lastChange, seriesColors, tooltipProps } from '@/lib/chart-theme';
import { chartSummaryParts } from '@/lib/chart-summary';
import { formatChange } from '@/lib/format';
import { ChartCard } from '@/components/chart-card';
import {
  demoSalesReport,
  isImportedSalesReport,
  OTHER_SERIES,
  parseSalesReport,
  TOTAL_SERIES,
  type ImportedSalesReport,
  type SalesPoint,
  type SalesSeries,
} from '@/lib/sales-report';
import { Reveal, SectionTitle } from './common';
import { Button, Card, InlineStatus } from '@/components/ui';
import { EmptyState } from '@/components/states';
import { useSession } from '@/lib/session';
import { Delta, percentChange } from '@/components/delta';
import { KpiGrid, KpiTile } from '@/components/kpi';

// v2: series are read from the file. Reports saved by v1 (fixed distributors) are discarded.
const salesStorageKey = 'shift-market-sales-report-v2';
/** Rounds up to a tidy axis maximum: 1 010 → 1 200, 87 → 90. */
function niceCeiling(value: number) {
  if (value <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(value)) / 5;
  return Math.ceil(value / step) * step;
}


function loadSavedReport(): ImportedSalesReport | null {
  try {
    window.localStorage.removeItem('shift-market-sales-report-v1');
    const saved = window.localStorage.getItem(salesStorageKey);
    const parsed = saved ? JSON.parse(saved) : null;
    if (isImportedSalesReport(parsed)) return parsed;
    if (saved) window.localStorage.removeItem(salesStorageKey);
  } catch {
    // Storage can be unavailable (private mode); nothing is saved then.
  }
  return null;
}

export function SalesDashboard() {
  const { locale, t } = useI18n();
  const { demo } = useSession();
  const [report, setReport] = useState<ImportedSalesReport | null>(loadSavedReport);
  // The outcome of the last upload or removal: loaded (success), removed (info) or failed (error).
  const [notice, setNotice] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  // The example belongs to the demo only: a signed-in brand never sees invented orders as its own.
  const activeReport = report ?? (demo ? demoSalesReport : null);

  useEffect(() => {
    if (window.location.hash === '#sales-report') sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const uploadReport = async (file?: File) => {
    if (!file) return;
    // A new upload clears the last outcome, so its own result is shown (and announced) afresh.
    setNotice(null);
    try {
      const parsed = await parseSalesReport(file);
      setReport(parsed);
      try { window.localStorage.setItem(salesStorageKey, JSON.stringify(parsed)); } catch { /* keep in memory only */ }
      setNotice({ tone: 'success', text: t('Отчёт загружен. Диаграммы построены по вашим данным.') });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? t(error.message) : t('Не удалось обработать отчёт. Проверьте формат файла.') });
    }
  };

  const resetReport = () => {
    setReport(null);
    try { window.localStorage.removeItem(salesStorageKey); } catch { /* nothing stored */ }
    setNotice({ tone: 'info', text: demo ? t('Загруженный отчёт удалён. Показаны демонстрационные данные.') : t('sales.removed') });
  };

  const upload = <>
    <label className="rf-button rf-button--secondary upload-button" htmlFor="sales-report-upload"><UploadCloud aria-hidden />{t('Загрузить отчёт')}</label>
    <input id="sales-report-upload" type="file" accept=".csv,.xlsx,.xls" onChange={(event) => { void uploadReport(event.target.files?.[0]); event.currentTarget.value = ''; }} data-testid="input-sales-report" />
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

  const latest = activeReport.points.at(-1);
  const firstPeriod = activeReport.points[0]?.period;
  const lastPeriod = latest?.period;
  const previous = activeReport.points.at(-2);
  const growth = percentChange(latest?.total, previous?.total);
  const seriesLabel = (series: SalesSeries) => series.label === TOTAL_SERIES ? t('Всего') : series.label === OTHER_SERIES ? t('Прочие') : report ? series.label : t(series.label);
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
          <p className="block-scope" data-testid="sales-report-scope">{[t(report ? 'sales.source.uploaded' : 'sales.source.demo'), firstPeriod && lastPeriod ? fill(t('sales.scope'), { from: formatMonthYear(firstPeriod, locale), to: formatMonthYear(lastPeriod, locale) }) : null].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="report-actions">
          {upload}
          {report && <Button variant="danger" icon={<Trash2 />} onClick={resetReport} data-testid="button-clear-sales-report">{t('Очистить')}</Button>}
        </div>
      </div>
      <Reveal className="report-reveal" label={t('О файле')} meta={activeReport.fileName} testId="reveal-report">
        <p className="report-note">{t('Главная диаграмма суммирует заказы по дистрибьюторам за каждый период.')}</p>
        <div className="report-meta">
          <span><FileSpreadsheet size={13} /> {activeReport.fileName}</span>
          <span>{formatNumber(activeReport.rowsProcessed, locale)} {t('строк обработано')}</span>
          <span>{report ? t('Источник: загруженный файл') : t('Источник: демонстрационный отчёт')}</span>
          <span className="privacy-note"><ShieldCheck size={13} /> {t('Файл обрабатывается в браузере и никуда не отправляется.')}</span>
        </div>
      </Reveal>
      {status}
      <KpiGrid columns={3} className="sales-summary-strip">
        <KpiTile size="sm" label={t('Заказы за последний период')} value={latest ? formatNumber(latest.total, locale) : null} />
        <KpiTile size="sm" label={t('Динамика к прошлому периоду')} value={<Delta pct={growth} testId="sales-summary-change" />} />
        <KpiTile size="sm" label={t('Периодов в отчёте')} value={formatNumber(activeReport.points.length, locale)} />
      </KpiGrid>
      <ChartCard
        bare
        className="brand-orders-chart-card"
        testId="brand-orders-chart"
        title={t('Динамика заказов бренда')}
        summary={chartSummaryParts(activeReport.points.map((point) => ({ label: formatMonthYear(point.period, locale), value: point.total })), { value: (value) => formatNumber(value, locale), change: (pct) => formatChange(pct, locale) })}
        rows={activeReport.points}
        rowKey={(point) => point.period}
        columns={[
          { key: 'period', label: t('Период'), render: (point) => formatMonthYear(point.period, locale) },
          { key: 'total', label: t('Всего'), numeric: true, render: (point) => formatNumber(point.total, locale) },
          ...(hasBreakdown ? activeReport.series.map((series) => ({ key: series.key, label: seriesLabel(series), numeric: true, render: (point: SalesPoint) => (point[series.key] == null ? '' : formatNumber(Number(point[series.key]), locale)) })) : []),
        ]}
        single={<KpiTile size="sm" label={formatMonthYear(activeReport.points[0]?.period ?? '', locale)} value={activeReport.points[0] ? formatNumber(activeReport.points[0].total, locale) : null} />}
      >
        <div className="brand-orders-chart">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={activeReport.points} margin={{ top: 12, right: 20, left: 0, bottom: 0 }}>
              <defs><linearGradient id="brand-orders-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={chartColors.accent} stopOpacity={0.14} /><stop offset="100%" stopColor={chartColors.accent} stopOpacity={0.02} /></linearGradient></defs>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="period" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} tickFormatter={(period) => formatMonthShort(String(period), locale)} />
              <YAxis tick={axisTick} axisLine={false} tickLine={false} width={52} tickFormatter={(value) => formatNumber(Number(value), locale)} />
              <Tooltip {...tooltipProps} labelFormatter={(period) => formatMonthYear(String(period), locale)} formatter={(value) => [formatNumber(Number(value), locale), t('Заказы')]} />
              <Area type="monotone" dataKey="total" name={t('Заказы бренда')} stroke={chartColors.accent} strokeWidth={2.5} fill="url(#brand-orders-gradient)" dot={{ r: 3, fill: chartColors.accent, strokeWidth: 0 }} activeDot={{ r: 5, fill: chartColors.accent, stroke: chartColors.surface, strokeWidth: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>
    </section>
    {hasBreakdown ? <>
      <SectionTitle title={t('Динамика по дистрибьюторам')} note={t('заказы по каждому партнёру')} />
      <div className="distributor-chart-grid">
        {activeReport.series.map((series) => <SeriesChart key={series.key} series={series} label={seriesLabel(series)} data={activeReport.points} color={colors[series.label]} max={seriesMax} />)}
      </div>
    </> : <p className="section-note standalone" data-testid="status-no-breakdown">{t('В отчёте нет разбивки по дистрибьюторам, показан только общий итог.')}</p>}
  </>;
}

/**
 * Small multiples share one vertical scale, so a partner with 480 orders does not look as big as one
 * with 1 010. The header carries the latest value and its change, which the line alone cannot show.
 */
function SeriesChart({ series, label, data, color, max }: { series: SalesSeries; label: string; data: SalesPoint[]; color: string; max: number }) {
  const { locale, t } = useI18n();
  const values = data.map((point) => Number(point[series.key] ?? 0));
  const latest = values.at(-1) ?? 0;
  const change = lastChange(values);
  const summary = chartSummaryParts(data.map((point) => ({ label: formatMonthYear(point.period, locale), value: point[series.key] == null ? null : Number(point[series.key]) })), { value: (value) => formatNumber(value, locale), change: (pct) => formatChange(pct, locale) });
  const sentence = summary ? fill(t('chart.summary'), { title: label, from: summary.from, to: summary.to, last: summary.last, change: summary.change ? fill(t('chart.summary.change'), { change: summary.change }) : '', min: summary.min, minAt: summary.minAt, max: summary.max, maxAt: summary.maxAt }) : label;
  return <section className="distributor-chart" data-testid={`chart-distributor-${label.toLowerCase().replace(/\s/g, '-')}`}>
    <div className="distributor-chart-head">
      <div><span className="chart-color" style={{ background: color }} /><strong>{label}</strong></div>
      <span><b>{formatNumber(latest, locale)}</b> {t('заказов')}{change !== null && <em><Delta pct={change} /></em>}</span>
    </div>
    {/* A small multiple: its picture is named by its one-line summary; the brand chart's table holds every point. */}
    <div role="img" aria-label={sentence}>
    <ResponsiveContainer width="100%" height={168}>
      <LineChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="period" tick={{ ...axisTick, fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={14} tickFormatter={(period) => formatMonthShort(String(period), locale)} />
        <YAxis tick={{ ...axisTick, fontSize: 10 }} axisLine={false} tickLine={false} width={40} domain={[0, max]} tickCount={3} tickFormatter={(value) => formatNumber(Number(value), locale)} />
        <Tooltip {...tooltipProps} contentStyle={{ ...tooltipProps.contentStyle, fontSize: 11 }} labelFormatter={(period) => formatMonthYear(String(period), locale)} formatter={(value) => [formatNumber(Number(value), locale), t('Заказы')]} />
        <Line type="monotone" dataKey={series.key} name={label} stroke={color} strokeWidth={2.2} dot={false} activeDot={{ r: 4, fill: color, stroke: chartColors.surface, strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
    </div>
  </section>;
}
