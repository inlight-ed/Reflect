import { useState } from 'react';
import { Link } from 'wouter';
import { getGetBrandCardsQueryKey, getGetCompetitorsQueryKey, useGetBrandCards, useGetCompetitors } from '@workspace/api-client-react';
import { useIsBrand } from '@/lib/session';
import { formatCurrency, formatNumber, useI18n } from '@/lib/i18n';
import { formatChange } from '@/lib/format';
import { DEMO_BRAND_SKU, UNDERCUT_PCT, summarizeSellerPrices, vsMedian } from '@/lib/seller-prices';
import { EmptyState, ErrorState, Hint, LoadingState, MissingValue, PageFrame, PageHead, SectionTitle, SummaryCard } from '@/components/common';
import { MarketSection } from '@/components/market';
import { SellerPriceTiles } from '@/components/seller-prices';

const DEFAULT_SKU = DEMO_BRAND_SKU;

export default function CompetitorsPage() {
  const { locale, sourceT, t } = useI18n();
  const brand = useIsBrand();
  // A brand's own cards carry its RRP; a store has none.
  const brandCards = useGetBrandCards({ query: { queryKey: getGetBrandCardsQueryKey(), enabled: brand } });
  const cards = brand ? brandCards.data ?? [] : [];
  // A link from a brand signal or the brand overview opens that card (?sku=); a brand otherwise opens its first card.
  const [urlSku] = useState(() => { const sku = new URLSearchParams(window.location.search).get('sku') ?? ''; return /^\d{5,12}$/.test(sku) ? sku : null; });
  const [chosenSku, setSelectedSku] = useState<string | null>(null);
  const [typedSku, setSkuInput] = useState<string | null>(null);
  const selectedSku = chosenSku ?? urlSku ?? cards[0]?.kaspiSku ?? DEFAULT_SKU;
  const skuInput = typedSku ?? selectedSku;
  const rrp = cards.find((card) => card.kaspiSku === selectedSku)?.rrp;
  const query = useGetCompetitors({ kaspiSku: selectedSku }, { query: { queryKey: getGetCompetitorsQueryKey({ kaspiSku: selectedSku }), enabled: !brand || !brandCards.isLoading } });
  if (query.isLoading || (brand && brandCards.isLoading)) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState error={query.error} onRetry={query.refetch} source={query.data?.source} />;
  const data = query.data;
  const sellers = Array.isArray(data.sellers) ? data.sellers : [];
  const alternatives = Array.isArray(data.alternatives) ? data.alternatives : [];
  const detail = data.detail
    ? sourceT(data.detail)
    : data.status === 'NO_DATA'
      ? t('No RedStat data found for this SKU.')
      : data.status === 'UNAVAILABLE'
        ? t('RedStat is temporarily unavailable.')
        : data.status === 'PARTIAL'
          ? t('RedStat returned partial data.')
          : undefined;
  const prices = summarizeSellerPrices(sellers, rrp);
  const canSubmit = skuInput.trim().length > 0 && !query.isFetching;
  return <PageFrame>
    <PageHead eyebrow={t(brand ? 'sellers.eyebrow' : 'REDSTAT COMPETITOR ANALYSIS')} title={t(brand ? 'nav.sellersKaspi' : 'Analyze competitors')} subtitle={t(brand ? 'sellers.subtitle' : 'Enter a Kaspi SKU to inspect its sellers and comparable products.')} source={data.source} sourceStatus={data.source === 'REDSTAT' ? data.status : undefined} refreshedAt={data.source === 'REDSTAT' ? data.refreshedAt : undefined} refreshedKind="checked" dataAsOf={data.dataAsOf} />
    <form className="card competitor-query" onSubmit={(event) => { event.preventDefault(); const nextSku = skuInput.trim(); if (nextSku === selectedSku) void query.refetch(); else setSelectedSku(nextSku); }}>
      <div className="field"><label htmlFor="competitor-kaspi-sku"><Hint term="SKU">{t('Kaspi product code')}</Hint></label><input id="competitor-kaspi-sku" inputMode="numeric" value={skuInput} onChange={(event) => setSkuInput(event.target.value)} maxLength={64} required data-testid="input-competitor-sku" /></div>
      <button className="btn" type="submit" disabled={!canSubmit} data-testid="button-analyze-competitors">{query.isFetching ? t('Loading…') : t('Analyze SKU')}</button>
    </form>
    {detail && <div className="card card-pad competitor-status" role="status" data-testid="redstat-connection-status"><strong>{t('RedStat data status')}</strong><p>{detail}</p>{data.detail === 'connector.redstat.connect_in_settings' && <Link href="/settings" className="btn secondary">{t('competitors.openSettings')}</Link>}</div>}
    {data.insight && <SummaryCard insight={data.insight} />}
    {data.market && <MarketSection market={data.market} />}
    {prices && <section aria-labelledby="seller-prices-title" data-testid="seller-prices">
      <SectionTitle title={<span id="seller-prices-title">{t('prices.title')}</span>} note={t(prices.reference === 'RRP' ? 'prices.noteRrp' : 'prices.note')} />
      <SellerPriceTiles prices={prices} />
    </section>}
    <SectionTitle title={t('Sellers on this Kaspi card')} note={<>{sellers.length} {t('offers')}</>} />
    <div className="card table-wrap">{sellers.length ? <table className="data-table"><thead><tr><th>{t('Seller')}</th><th className="num">{t('Price')}</th>{prices && <th className="num">{t(prices.reference === 'RRP' ? 'prices.vsRrp' : 'prices.vsMedian')}</th>}<th className="num">{t('Rating')}</th><th className="num">{t('Reviews')}</th><th>{t('Availability')}</th></tr></thead><tbody>{sellers.map((seller, index) => <tr key={`${seller.name}-${index}`}><td>{seller.url ? <a href={seller.url} target="_blank" rel="noreferrer noopener">{seller.name}</a> : seller.name}</td><td className="num">{formatCurrency(seller.price, locale, Number.isInteger(seller.price) ? 0 : 2)}</td>{prices && <td className="num">{typeof seller.price === 'number' && seller.price > 0 ? (() => { const pct = vsMedian(seller.price, prices.referencePrice); return <span className={pct <= -UNDERCUT_PCT ? 'negative' : undefined}>{formatChange(pct, locale)}</span>; })() : <MissingValue reason="notProvided" />}</td>}<td className="num">{seller.rating == null ? <MissingValue reason="notProvided" /> : seller.rating}</td><td className="num">{seller.reviews == null ? <MissingValue reason="notProvided" /> : formatNumber(seller.reviews, locale)}</td><td>{seller.availability ?? <MissingValue reason="notProvided" />}</td></tr>)}</tbody></table> : <EmptyState label="seller offers" />}</div>
    <SectionTitle title={t('Comparable products')} note={<>{alternatives.length} {t('products')}</>} />
    <div className="card table-wrap">{alternatives.length ? <table className="data-table"><thead><tr><th>{t('Kaspi SKU')}</th><th>{t('Product')}</th><th className="num">{t('Price')}</th><th className="num">{t('Seller count')}</th><th className="num">{t('Sales in snapshot')}</th></tr></thead><tbody>{alternatives.map((product) => <tr key={product.kaspiSku}><td>{product.kaspiSku}</td><td>{product.name}</td><td className="num">{product.price == null ? <MissingValue reason="notProvided" /> : formatCurrency(product.price, locale, Number.isInteger(product.price) ? 0 : 2)}</td><td className="num">{product.sellerCount == null ? <MissingValue reason="notProvided" /> : formatNumber(product.sellerCount, locale)}</td><td className="num">{product.saleQty == null ? <MissingValue reason="notProvided" /> : formatNumber(product.saleQty, locale)}</td></tr>)}</tbody></table> : <EmptyState label="comparable products" />}</div>
  </PageFrame>;
}
