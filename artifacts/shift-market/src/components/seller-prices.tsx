import { fill, formatCurrency, formatNumber, useI18n } from '@/lib/i18n';
import { formatChange } from '@/lib/format';
import { UNDERCUT_PCT, type SellerPriceSummary } from '@/lib/seller-prices';
import { KpiGrid, KpiTile } from '@/components/kpi';

/** The four price-discipline figures of one Kaspi card, against the RRP when set: on Competitors and on the brand overview. */
export function SellerPriceTiles({ prices }: { prices: SellerPriceSummary }) {
  const { locale, t } = useI18n();
  return (
    <KpiGrid className="seller-price-tiles">
      <KpiTile label={t('prices.count')} value={formatNumber(prices.count, locale)} valueTestId="seller-prices-count" />
      {prices.reference === 'RRP'
        ? <KpiTile label={t('prices.rrp')} value={formatCurrency(prices.referencePrice, locale)} valueTestId="seller-prices-rrp" note={fill(t('prices.medianShort'), { price: formatCurrency(prices.median, locale) })} />
        : <KpiTile label={t('prices.median')} value={formatCurrency(prices.median, locale)} valueTestId="seller-prices-median" />}
      <KpiTile label={t('prices.range')} value={`${formatCurrency(prices.min, locale)} – ${formatCurrency(prices.max, locale)}`} valueTestId="seller-prices-range" note={fill(t('prices.spread'), { pct: formatChange(prices.spreadPct, locale).replace(/^\+/, '') })} />
      <KpiTile label={fill(t(prices.reference === 'RRP' ? 'prices.undercutRrp' : 'prices.undercut'), { pct: UNDERCUT_PCT })} value={formatNumber(prices.undercutting, locale)} valueTone={prices.undercutting ? 'negative' : undefined} valueTestId="seller-prices-undercut" note={t('prices.undercut.hint')} />
    </KpiGrid>
  );
}
