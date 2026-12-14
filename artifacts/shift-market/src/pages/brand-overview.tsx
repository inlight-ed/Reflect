import { useState, type FormEvent } from 'react';
import { getGetCompetitorsQueryKey, useGetCompetitors, useGetDashboard, useGetExternalMedia } from '@workspace/api-client-react';
import { Link } from 'wouter';
import { formatCurrency, formatLongDate, useI18n } from '@/lib/i18n';
import { summarizeSellerPrices, DEMO_BRAND_SKU } from '@/lib/seller-prices';
import { useSession } from '@/lib/session';
import { useNow } from '@/lib/use-now';
import { BlockError, EmptyState, PageFrame, PageHead, SectionTitle, Timeline, demoSource } from '@/components/common';
import { SalesDashboard } from '@/components/sales-dashboard';
import { SellerPriceTiles } from '@/components/seller-prices';

/**
 * The overview of a brand that sells through retail chains and resellers on their own Kaspi cabinets
 * (PRODUCT.md, "brand through a seller network"). It has no orders of its own on Kaspi, so instead of a
 * store's GMV it answers three questions in order: which partner grows, who sells my card and at what
 * price, and what media gave. Each block reads the same API as its full page and links to it.
 * Shown in the brand demo and in a BRAND workspace; there the brand names its own Kaspi card.
 */
const CARD_KEY = 'reflect-brand-card:';

/** The card a brand workspace watches, kept per workspace in this browser; nothing is sent until it is set. */
function readCard(workspaceId: string) {
  try { return window.localStorage.getItem(CARD_KEY + workspaceId) ?? ''; } catch { return ''; }
}
function saveCard(workspaceId: string, sku: string) {
  try { window.localStorage.setItem(CARD_KEY + workspaceId, sku); } catch { /* kept for this visit only */ }
}

export default function BrandOverviewPage() {
  const { locale, t } = useI18n();
  const now = useNow(60_000);
  const { demo, workspace } = useSession();
  const workspaceId = workspace?.id ?? '';
  const [card, setCard] = useState(() => (demo ? DEMO_BRAND_SKU : readCard(workspaceId)));
  const [cardInput, setCardInput] = useState(card);
  const kaspiSku = demo ? DEMO_BRAND_SKU : card;
  const competitors = useGetCompetitors({ kaspiSku }, { query: { queryKey: getGetCompetitorsQueryKey({ kaspiSku }), enabled: Boolean(kaspiSku) } });
  const chooseCard = (event: FormEvent) => {
    event.preventDefault();
    const sku = cardInput.trim();
    if (!/^\d{5,12}$/.test(sku)) return;
    saveCard(workspaceId, sku);
    setCard(sku);
  };
  const media = useGetExternalMedia();
  const dashboard = useGetDashboard();
  const sellers = Array.isArray(competitors.data?.sellers) ? competitors.data.sellers : [];
  const prices = summarizeSellerPrices(sellers);
  const impacts = Array.isArray(media.data?.impacts) ? media.data.impacts : [];
  const campaigns = Array.isArray(media.data?.campaigns) ? media.data.campaigns : [];
  // The campaign with the largest estimated extra GMV is the one worth a sentence on the overview.
  const impact = [...impacts].sort((a, b) => b.incremental - a.incremental)[0];
  const campaign = impact ? campaigns.find((item) => item.id === impact.campaignId) : undefined;
  const timeline = Array.isArray(dashboard.data?.timeline) ? dashboard.data.timeline : [];

  return (
    <PageFrame className="rf-overview rf-brand-overview">
      <PageHead eyebrow={formatLongDate(now, locale)} title="brand.title" subtitle="brand.subtitle" source={demo ? demoSource : undefined} mode={demo ? 'DEMO' : undefined} />

      <section className="rf-overview-section" aria-labelledby="brand-partners">
        <SectionTitle title={<span id="brand-partners">{t('brand.partners')}</span>} note={t('brand.partners.note')} />
        <SalesDashboard />
      </section>

      <section className="rf-overview-section" aria-labelledby="brand-prices" data-testid="brand-prices">
        <SectionTitle title={<span id="brand-prices">{t('brand.prices')}</span>} note={t('prices.note')} />
        {!demo && <form className="rf-brand-card-form" onSubmit={chooseCard}>
          <label htmlFor="brand-card">{t('brand.card.label')}</label>
          <input id="brand-card" inputMode="numeric" value={cardInput} onChange={(event) => setCardInput(event.target.value)} placeholder="11700213" data-testid="input-brand-card" />
          <button type="submit" className="btn secondary btn-small" disabled={!/^\d{5,12}$/.test(cardInput.trim())} data-testid="button-brand-card">{t('brand.card.show')}</button>
        </form>}
        {!kaspiSku
          ? <div className="card"><p className="rf-brand-hint" data-testid="brand-card-empty">{t('brand.card.empty')}</p></div>
          : competitors.isError
            ? <BlockError error={competitors.error} onRetry={competitors.refetch} what={t('brand.prices')} testId="brand-prices-error" />
            : prices
              ? <>
                <p className="rf-brand-card-name">{t('brand.prices.card')} {kaspiSku}</p>
                <SellerPriceTiles prices={prices} />
                <p className="rf-brand-more"><Link href="/competitors" data-testid="link-brand-sellers">{t('brand.prices.more')}</Link></p>
              </>
              : <div className="card"><EmptyState label="seller offers" /></div>}
      </section>

      <section className="rf-overview-section" aria-labelledby="brand-media" data-testid="brand-media">
        <SectionTitle title={<span id="brand-media">{t('brand.media')}</span>} note={t('brand.media.note')} />
        {impact && campaign
          ? <div className="grid grid-4 seller-price-tiles">
            <div className="card metric-card"><div className="eyebrow">{t('Кампания')}</div><div className="metric-value rf-brand-campaign">{campaign.name}</div><div className="metric-change neutral">{t(campaign.channel)}</div></div>
            <div className="card metric-card"><div className="eyebrow">{t('Бюджет')}</div><div className="metric-value">{formatCurrency(campaign.budget, locale)}</div></div>
            <div className="card metric-card"><div className="eyebrow">{t('Дополнительный GMV')}</div><div className="metric-value" data-testid="brand-media-incremental">{formatCurrency(impact.incremental, locale)}</div><div className="metric-change neutral">{t('brand.media.estimate')}</div></div>
            <div className="card metric-card"><div className="eyebrow">{t('brand.media.confidence')}</div><div className="metric-value">{impact.confidence}%</div></div>
          </div>
          : <div className="card"><EmptyState label="campaigns" /></div>}
        <p className="rf-brand-more"><Link href="/external-media">{t('brand.media.more')}</Link></p>
      </section>

      <section className="rf-overview-section" aria-labelledby="brand-log">
        <SectionTitle title={<span id="brand-log">{t('Как мы к этому пришли')}</span>} note={t('события, повлиявшие на снимок')} />
        <Timeline events={timeline} windowLabel={t('последние 7 дней')} />
      </section>
    </PageFrame>
  );
}
