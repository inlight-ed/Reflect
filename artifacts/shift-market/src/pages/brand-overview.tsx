import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetBrandCardsQueryKey, getGetBrandSignalsQueryKey, getGetCompetitorsQueryKey, useAddBrandCard, useGetBrandCards, useGetCompetitors, useGetDashboard, useGetExternalMedia, useRemoveBrandCard } from '@workspace/api-client-react';
import { HoldButton } from '@/components/motion';
import { Link } from 'wouter';
import { fill, formatCurrency, formatLongDate, useI18n } from '@/lib/i18n';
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
 * Shown in the brand demo and in a BRAND workspace; there the brand keeps its own list of Kaspi
 * cards on the server, so every member sees the same cards, and picks one to look at.
 */
export default function BrandOverviewPage() {
  const { locale, t } = useI18n();
  const now = useNow(60_000);
  const { demo, workspace } = useSession();
  const queryClient = useQueryClient();
  const writer = !demo && workspace?.role !== 'VIEWER';
  const cardsQuery = useGetBrandCards({ query: { queryKey: getGetBrandCardsQueryKey(), enabled: !demo } });
  const cards = demo ? [] : cardsQuery.data ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const [cardInput, setCardInput] = useState('');
  const kaspiSku = demo ? DEMO_BRAND_SKU : (cards.some((card) => card.kaspiSku === picked) ? picked! : cards[0]?.kaspiSku ?? '');
  const refreshCards = () => Promise.all([queryClient.invalidateQueries({ queryKey: getGetBrandCardsQueryKey() }), queryClient.invalidateQueries({ queryKey: getGetBrandSignalsQueryKey() })]);
  const add = useAddBrandCard({ mutation: { onSuccess: async (card) => { setPicked(card.kaspiSku); setCardInput(''); await refreshCards(); } } });
  const remove = useRemoveBrandCard({ mutation: { onSuccess: async () => { setPicked(null); await refreshCards(); } } });
  const validInput = /^\d{5,12}$/.test(cardInput.trim());
  const chooseCard = (event: FormEvent) => {
    event.preventDefault();
    if (validInput) add.mutate({ data: { kaspiSku: cardInput.trim() } });
  };
  const competitors = useGetCompetitors({ kaspiSku }, { query: { queryKey: getGetCompetitorsQueryKey({ kaspiSku }), enabled: Boolean(kaspiSku) } });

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
        {cards.length > 0 && <div className="rf-brand-cards" role="group" aria-label={t('brand.cards')} data-testid="brand-cards">
          {cards.map((card) => <button type="button" key={card.kaspiSku} className={`rf-brand-chip ${card.kaspiSku === kaspiSku ? 'active' : ''}`} aria-pressed={card.kaspiSku === kaspiSku} onClick={() => setPicked(card.kaspiSku)} data-testid={`brand-card-${card.kaspiSku}`}>{card.name ?? card.kaspiSku}</button>)}
        </div>}
        {writer && <form className="rf-brand-card-form" onSubmit={chooseCard}>
          <label htmlFor="brand-card">{t('brand.card.label')}</label>
          <input id="brand-card" inputMode="numeric" value={cardInput} onChange={(event) => setCardInput(event.target.value)} placeholder="11700213" data-testid="input-brand-card" />
          <button type="submit" className="btn secondary btn-small" disabled={!validInput || add.isPending} data-testid="button-brand-card">{t('brand.card.add')}</button>
          {kaspiSku && <HoldButton className="btn-small secondary danger" description={fill(t('brand.card.remove.confirm'), { sku: kaspiSku })} onConfirm={() => remove.mutate({ kaspiSku })} testId="button-brand-card-remove">{t('brand.card.remove')}</HoldButton>}
        </form>}
        {!kaspiSku
          ? <div className="card"><p className="rf-brand-hint" data-testid="brand-card-empty">{t('brand.card.empty')}</p></div>
          : competitors.isError
            ? <BlockError error={competitors.error} onRetry={competitors.refetch} what={t('brand.prices')} testId="brand-prices-error" />
            : prices
              ? <>
                <p className="rf-brand-card-name">{t('brand.prices.card')} {kaspiSku}</p>
                <SellerPriceTiles prices={prices} />
                <p className="rf-brand-more"><Link href={`/competitors?sku=${kaspiSku}`} data-testid="link-brand-sellers">{t('brand.prices.more')}</Link></p>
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
