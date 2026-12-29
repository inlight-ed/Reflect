import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ExternalLink, HelpCircle, Plus, ThumbsDown, ThumbsUp } from 'lucide-react';
import { Link, useLocation, useSearch } from 'wouter';
import { getGetCardAnalysisQueryKey, useCreateCardEvent, useGetCardAnalysis, type CardEventInputKind, type CheckItem } from '@workspace/api-client-react';
import { formatCurrency, formatDate, useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { EmptyState, ErrorState, LoadingState, MissingValue, PageFrame, PageHead, SectionTitle, SourcePill, useText } from '@/components/common';
import { Onboarding } from '@/components/seller';
import { readParam, withParam } from '@/lib/url-state';
import { Delta } from '@/components/delta';
import { Button, Card, InlineStatus, Select, TextField } from '@/components/ui';

const eventKinds: CardEventInputKind[] = ['PHOTO', 'TITLE', 'DESCRIPTION', 'PRICE', 'OTHER'];
const marketChecks = new Set(['card.rating', 'card.reviews', 'card.negative', 'card.price', 'card.sellers']);

function CheckCard({ item }: { item: CheckItem }) {
  const { t } = useI18n();
  const text = useText();
  const Icon = item.status === 'PASS' ? CheckCircle2 : item.status === 'WARN' ? AlertTriangle : HelpCircle;
  return (
    <Card padding="default" className={`check-card ${item.status.toLowerCase()}`} data-testid={`check-${item.key}`}>
      <div className="check-head"><Icon size={16} aria-hidden /><span className="rf-card__title">{t(item.key)}</span></div>
      <p>{item.status === 'UNKNOWN' ? t(item.key === 'card.trend' ? 'card.unknown.trend' : marketChecks.has(item.key) ? 'card.unknown.redstat' : 'card.unknown.orders') : text(`${item.key}.desc`, item.params)}</p>
    </Card>
  );
}

function AddEvent({ sku }: { sku: string }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const create = useCreateCardEvent();
  const [kind, setKind] = useState<CardEventInputKind>('PHOTO');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  return (
    <Card as="form" padding="default" className="event-form" onSubmit={(event) => {
      event.preventDefault();
      create.mutate({ data: { sku, kind, ...(note.trim() ? { note: note.trim() } : {}), happenedAt: `${date}T12:00:00+05:00` } }, { onSuccess: () => { setNote(''); void queryClient.invalidateQueries({ queryKey: getGetCardAnalysisQueryKey().slice(0, 1) }); } });
    }}>
      <Select id="event-kind" className="event-form__kind" label={t('card.events.kind')} value={kind} onChange={(event) => setKind(event.target.value as CardEventInputKind)} options={eventKinds.map((value) => ({ value, label: t(`event.${value}`) }))} />
      <TextField id="event-date" className="event-form__date" label={t('card.events.date')} type="date" value={date} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setDate(event.target.value)} />
      <TextField id="event-note" className="event-form__note" label={t('card.events.note.label')} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} />
      <Button type="submit" icon={<Plus />} pending={create.isPending} data-testid="button-add-event">{t('card.events.add')}</Button>
    </Card>
  );
}

export default function ContentPage() {
  const { locale, sourceT, t } = useI18n();
  const text = useText();
  const { signedIn } = useSession();
  // The picked product lives in the address (?sku=…), so a reload, a link and Back/Forward show the same product.
  const [path, navigate] = useLocation();
  const search = useSearch();
  const sku = readParam(search, 'sku');
  const query = useGetCardAnalysis(sku ? { sku } : undefined);
  // The API answers an unknown SKU with its default product. Drop the stale id from the address
  // (replace: a correction, not a new step in history) so it shows what is on screen, as with no id.
  const resolvedSku = query.data?.sku;
  const stale = Boolean(sku) && !query.isLoading && !query.isError && query.data !== undefined && resolvedSku !== sku;
  useEffect(() => {
    if (stale) navigate(`${path}${withParam(window.location.search, 'sku', undefined)}`, { replace: true });
  }, [stale, path, navigate]);
  // One history entry per pick; every other query parameter is kept.
  const pick = (next: string) => navigate(`${path}${withParam(window.location.search, 'sku', next)}`);
  // While the id is being corrected the page waits, so the picker never shows one product and the address another.
  if (query.isLoading || stale) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const data = query.data;
  const head = <PageHead title={t('card.title')} subtitle={t('card.subtitle')} source={data.source} mode={data.mode} />;
  if (data.mode === 'EMPTY') return <PageFrame>{head}<Onboarding /></PageFrame>;
  if (!data.sku) return <PageFrame>{head}<Card padding="default"><EmptyState label="products" message={t('card.noProducts')} /></Card></PageFrame>;

  return (
    <PageFrame>
      {head}
      <Card padding="default" className="card-selector">
        <Select id="card-sku" className="card-selector__field" label={t('card.select')} value={data.sku} onChange={(event) => pick(event.target.value)} data-testid="select-card-sku"
          options={data.products.map((product) => ({ value: product.sku, label: `${product.name} · ${product.sku}` }))} />
        <div className="card-facts">
          {data.revenue !== undefined && <span>{t('Выручка')} · {t('period.30')} <strong>{formatCurrency(data.revenue, locale)}</strong></span>}
          {data.trendPct !== null && data.trendPct !== undefined && <Delta pct={data.trendPct} />}
          {data.kaspiUrl && <a href={data.kaspiUrl} target="_blank" rel="noreferrer noopener" className="rf-button rf-button--secondary"><ExternalLink aria-hidden />{t('card.openKaspi')}</a>}
        </div>
      </Card>
      {data.detail && <InlineStatus tone="warning" className="competitor-status"
        action={data.detail === 'connector.redstat.connect_in_settings' && signedIn ? <Link href="/settings" className="rf-button rf-button--secondary rf-button--sm">{t('competitors.openSettings')}</Link> : undefined}>{sourceT(data.detail)}</InlineStatus>}
      {!data.kaspiCode && data.mode === 'USER' && <InlineStatus tone="info" className="competitor-status" announce="none"
        action={<Link href="/data" className="rf-button rf-button--secondary rf-button--sm">{t('nav.data')}</Link>}>{t('card.noKaspiCode')}</InlineStatus>}

      <SectionTitle title={t('card.checklist')} note={t('card.checklist.note')} />
      <div className="grid grid-3">{data.checklist.filter((item) => !(data.detail === 'connector.redstat.connect_in_settings' && item.status === 'UNKNOWN' && marketChecks.has(item.key))).map((item) => <CheckCard key={item.key} item={item} />)}</div>

      {data.themes && (
        <>
          <SectionTitle title={data.reviews ? text('card.reviewsSummary', { count: data.reviews.count, rating: data.reviews.averageRating ?? 0 }) : t('card.themes.praise')} note={t(data.themes.mode === 'AI' ? 'card.themes.ai' : 'card.themes.rules')} />
          <div className="grid grid-2">
            <Card padding="default" className="theme-card positive"><div className="check-head"><ThumbsUp size={15} aria-hidden /><span className="rf-card__title">{t('card.themes.praise')}</span></div><div className="chips">{data.themes.praise.length ? data.themes.praise.map((theme) => <span className="chip" key={theme}>{t(theme)}</span>) : <MissingValue reason="notProvided" />}</div></Card>
            <Card padding="default" className="theme-card negative"><div className="check-head"><ThumbsDown size={15} aria-hidden /><span className="rf-card__title">{t('card.themes.complaints')}</span></div><div className="chips">{data.themes.complaints.length ? data.themes.complaints.map((theme) => <span className="chip" key={theme}>{t(theme)}</span>) : <MissingValue reason="notProvided" />}</div></Card>
          </div>
        </>
      )}

      <SectionTitle title={t('card.events')} note={t('card.events.note')} />
      {signedIn && data.mode === 'USER' ? <AddEvent sku={data.sku} /> : <p className="section-note standalone">{t('card.events.signin')}</p>}
      <Card padding="none" className="table-wrap">
        {data.events.length ? <table className="data-table"><thead><tr><th>{t('Дата')}</th><th>{t('card.events.kind')}</th><th className="num">{t('outcomes.before')}</th><th className="num">{t('outcomes.after')}</th><th className="num">{t('Рост')}</th></tr></thead><tbody>
          {data.events.map((event) => <tr key={event.id}>
            <td>{formatDate(event.happenedAt, locale)}</td>
            <td>{t(`event.${event.kind}`)}{event.note && <span className="table-sub">{event.note}</span>}</td>
            <td className="num">{event.beforePerDay === null || event.beforePerDay === undefined ? <MissingValue reason="notCalculable" /> : formatCurrency(event.beforePerDay, locale)}</td>
            <td className="num">{event.afterPerDay === null || event.afterPerDay === undefined ? <span className="neutral">{t('outcomes.waiting')}</span> : <>{formatCurrency(event.afterPerDay, locale)}<span className="table-sub">{text('outcomes.days', { days: event.daysAfter ?? 0 })}</span></>}</td>
            <td className="num"><Delta pct={event.changePct} /></td>
          </tr>)}
        </tbody></table> : <EmptyState label="events" message={t('card.events.empty')} />}
      </Card>
      <div className="section-gap" />
      <SourcePill source={data.source} />
    </PageFrame>
  );
}
