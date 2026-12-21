import { fill, formatCurrency, formatNumber, useI18n } from '@/lib/i18n';
import { formatChange } from '@/lib/format';
import { UNDERCUT_PCT, type SellerPriceSummary } from '@/lib/seller-prices';

/** The four price-discipline figures of one Kaspi card, against the RRP when set: on Competitors and on the brand overview. */
export function SellerPriceTiles({ prices }: { prices: SellerPriceSummary }) {
  const { locale, t } = useI18n();
  return (
    <div className="grid grid-4 seller-price-tiles">
      <div className="card metric-card"><div className="eyebrow">{t('prices.count')}</div><div className="metric-value" data-testid="seller-prices-count">{formatNumber(prices.count, locale)}</div></div>
      {prices.reference === 'RRP'
        ? <div className="card metric-card"><div className="eyebrow">{t('prices.rrp')}</div><div className="metric-value" data-testid="seller-prices-rrp">{formatCurrency(prices.referencePrice, locale)}</div><div className="metric-change neutral">{fill(t('prices.medianShort'), { price: formatCurrency(prices.median, locale) })}</div></div>
        : <div className="card metric-card"><div className="eyebrow">{t('prices.median')}</div><div className="metric-value" data-testid="seller-prices-median">{formatCurrency(prices.median, locale)}</div></div>}
      <div className="card metric-card"><div className="eyebrow">{t('prices.range')}</div><div className="metric-value" data-testid="seller-prices-range">{formatCurrency(prices.min, locale)} – {formatCurrency(prices.max, locale)}</div><div className="metric-change neutral">{fill(t('prices.spread'), { pct: formatChange(prices.spreadPct, locale).replace(/^\+/, '') })}</div></div>
      <div className="card metric-card"><div className="eyebrow">{fill(t(prices.reference === 'RRP' ? 'prices.undercutRrp' : 'prices.undercut'), { pct: UNDERCUT_PCT })}</div><div className={`metric-value ${prices.undercutting ? 'negative' : ''}`} data-testid="seller-prices-undercut">{formatNumber(prices.undercutting, locale)}</div><div className="metric-change neutral">{t('prices.undercut.hint')}</div></div>
    </div>
  );
}
