import { ArrowRight } from 'lucide-react';
import { Link } from 'wouter';
import { getGetBrandSignalsQueryKey, useGetBrandSignals, type BrandSignal } from '@workspace/api-client-react';
import { fill, formatCurrency, formatNumber, useI18n } from '@/lib/i18n';
import { UNDERCUT_PCT } from '@/lib/seller-prices';
import { Card } from '@/components/ui/card';
import { ErrorState, LoadingState, PageFrame, PageHead, SectionTitle, demoSource } from '@/components/common';

/** Worst first: a seller undercutting, then a card nobody sells, then one RedStat could not check. */
const ORDER: Record<BrandSignal['status'], number> = { UNDERCUT: 0, NO_SELLERS: 1, UNAVAILABLE: 2, OK: 3 };

function Row({ signal }: { signal: BrandSignal }) {
  const { locale, t } = useI18n();
  const serious = signal.status === 'UNDERCUT' || signal.status === 'NO_SELLERS';
  const params = { count: formatNumber(signal.undercutting ?? 0, locale), sellers: formatNumber(signal.sellers ?? 0, locale), pct: UNDERCUT_PCT, median: formatCurrency(signal.median ?? 0, locale), min: formatCurrency(signal.min ?? 0, locale), rrp: formatCurrency(signal.rrp ?? 0, locale) };
  const rrp = signal.reference === 'RRP';
  return (
    <li className={`attention-item ${serious ? 'high' : ''}`} data-testid={`brand-signal-${signal.kaspiSku}`}>
      <span className="attention-mark" aria-hidden />
      <div className="attention-copy">
        <strong>{fill(t(signal.status === 'UNDERCUT' && rrp ? 'brandSignal.UNDERCUT.rrp' : `brandSignal.${signal.status}`), params)}</strong>
        <span>{signal.name ? `${signal.name} · ` : ''}{t('brand.prices.card')} {signal.kaspiSku}{signal.status === 'UNDERCUT' ? ` · ${fill(t(rrp ? 'brandSignal.UNDERCUT.rrpDetail' : 'brandSignal.UNDERCUT.detail'), params)}` : ''}</span>
      </div>
      <Link href={`/competitors?sku=${encodeURIComponent(signal.kaspiSku)}`} className="attention-go" aria-label={t('attention.open')}><ArrowRight size={16} aria-hidden /></Link>
    </li>
  );
}

/** "Требует внимания" for a brand: price discipline on its cards instead of a store's stock and ads. */
export function BrandAttention() {
  const { t } = useI18n();
  const query = useGetBrandSignals({ query: { queryKey: getGetBrandSignalsQueryKey(), staleTime: 60_000 } });
  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const data = query.data;
  const cards = [...data.cards].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const serious = cards.filter((card) => card.status === 'UNDERCUT' || card.status === 'NO_SELLERS');
  const rest = cards.filter((card) => !serious.includes(card));
  const head = <PageHead title="nav.attention" lead="attention.title" subtitle="brandSignal.subtitle" source={data.mode === 'DEMO' ? demoSource : undefined} mode={data.mode === 'DEMO' ? 'DEMO' : undefined} />;
  return (
    <PageFrame>
      {head}
      {!data.connected && <Card padding="default" data-testid="brand-signals-offline">{t('brandSignal.offline')} <Link href="/settings">{t('brandSignal.offline.link')}</Link></Card>}
      {data.connected && cards.length === 0 && data.unchecked === 0 && <Card padding="default" data-testid="brand-signals-empty">{t('brandSignal.empty')} <Link href="/overview">{t('brandSignal.empty.link')}</Link></Card>}
      {serious.length > 0 && <>
        <SectionTitle title={t('attention.high')} note={String(serious.length)} />
        <ul className="attention-list" data-testid="brand-signals-high">{serious.map((signal) => <Row signal={signal} key={signal.kaspiSku} />)}</ul>
      </>}
      {rest.length > 0 && <>
        <SectionTitle title={t('brandSignal.rest')} note={String(rest.length)} />
        <ul className="attention-list" data-testid="brand-signals-rest">{rest.map((signal) => <Row signal={signal} key={signal.kaspiSku} />)}</ul>
      </>}
      {data.unchecked > 0 && <p className="rf-brand-more" data-testid="brand-signals-unchecked">{fill(t('brandSignal.unchecked'), { count: data.unchecked })}</p>}
    </PageFrame>
  );
}
