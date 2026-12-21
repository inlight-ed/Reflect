import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetBrandCardsQueryKey, getGetBrandSignalsQueryKey, getGetCompetitorsQueryKey, useAddBrandCard, useGetBrandCards, useGetCompetitors, useGetDashboard, useGetExternalMedia, useImportBrandPrices, useRemoveBrandCard } from '@workspace/api-client-react';
import { parseMatrices } from '@/lib/import-parse';
import { readPriceList } from '@/lib/price-list';
import { InlineStatus } from '@/components/ui';
import { HoldButton } from '@/components/motion';
import { Link } from 'wouter';
import { fill, formatCurrency, formatLongDate, useI18n } from '@/lib/i18n';
import { summarizeSellerPrices } from '@/lib/seller-prices';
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
  // The brand demo's one example card comes from the same API as a brand workspace's list.
  const cardsQuery = useGetBrandCards({ query: { queryKey: getGetBrandCardsQueryKey() } });
  const cards = cardsQuery.data ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const [cardInput, setCardInput] = useState('');
  const [rrpInput, setRrpInput] = useState<string | null>(null);
  const [importNote, setImportNote] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const kaspiSku = cards.some((card) => card.kaspiSku === picked) ? picked! : cards[0]?.kaspiSku ?? '';
  const openCard = cards.find((card) => card.kaspiSku === kaspiSku);
  const refreshCards = () => Promise.all([queryClient.invalidateQueries({ queryKey: getGetBrandCardsQueryKey() }), queryClient.invalidateQueries({ queryKey: getGetBrandSignalsQueryKey() })]);
  const add = useAddBrandCard({ mutation: { onSuccess: async (card) => { setPicked(card.kaspiSku); setCardInput(''); setRrpInput(null); await refreshCards(); } } });
  const importPrices = useImportBrandPrices();
  const rrpValue = (rrpInput ?? (openCard?.rrp ? String(openCard.rrp) : '')).replace(/\s/g, '').replace(',', '.');
  const validRrp = /^\d+(\.\d+)?$/.test(rrpValue) && Number(rrpValue) > 0;
  const saveRrp = (event: FormEvent) => {
    event.preventDefault();
    if (openCard && validRrp) add.mutate({ data: { kaspiSku: openCard.kaspiSku, rrp: Number(rrpValue) } });
  };
  const uploadPriceList = async (file: File | undefined) => {
    if (!file) return;
    setImportNote(null);
    try {
      const list = readPriceList(await parseMatrices(file));
      if (!list || !list.rows.length) {
        setImportNote({ tone: 'error', text: t('brand.priceList.notFound') });
        return;
      }
      const result = await importPrices.mutateAsync({ data: { rows: list.rows.slice(0, 500) } });
      await refreshCards();
      setRrpInput(null);
      setImportNote({ tone: 'success', text: fill(t('brand.priceList.done'), { updated: result.updated, added: result.added, skipped: result.skipped + list.skipped }) });
    } catch {
      setImportNote({ tone: 'error', text: t('brand.priceList.failed') });
    }
  };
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
  const prices = summarizeSellerPrices(sellers, openCard?.rrp);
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
        <SectionTitle title={<span id="brand-prices">{t('brand.prices')}</span>} note={t(prices?.reference === 'RRP' ? 'prices.noteRrp' : 'prices.note')} />
        {cards.length > 0 && <div className="rf-brand-cards" role="group" aria-label={t('brand.cards')} data-testid="brand-cards">
          {cards.map((card) => <button type="button" key={card.kaspiSku} className={`rf-brand-chip ${card.kaspiSku === kaspiSku ? 'active' : ''}`} aria-pressed={card.kaspiSku === kaspiSku} onClick={() => setPicked(card.kaspiSku)} data-testid={`brand-card-${card.kaspiSku}`}>{card.name ?? card.kaspiSku}</button>)}
        </div>}
        {writer && <form className="rf-brand-card-form" onSubmit={chooseCard}>
          <label htmlFor="brand-card">{t('brand.card.label')}</label>
          <input id="brand-card" inputMode="numeric" value={cardInput} onChange={(event) => setCardInput(event.target.value)} placeholder="11700213" data-testid="input-brand-card" />
          <button type="submit" className="btn secondary btn-small" disabled={!validInput || add.isPending} data-testid="button-brand-card">{t('brand.card.add')}</button>
          {kaspiSku && <HoldButton className="btn-small secondary danger" description={fill(t('brand.card.remove.confirm'), { sku: kaspiSku })} onConfirm={() => remove.mutate({ kaspiSku })} testId="button-brand-card-remove">{t('brand.card.remove')}</HoldButton>}
        </form>}
        {writer && openCard && <form className="rf-brand-card-form" onSubmit={saveRrp}>
          <label htmlFor="brand-rrp">{fill(t('brand.rrp.label'), { sku: openCard.name ?? openCard.kaspiSku })}</label>
          <input id="brand-rrp" inputMode="decimal" value={rrpInput ?? (openCard.rrp ? String(openCard.rrp) : '')} onChange={(event) => setRrpInput(event.target.value)} placeholder="6990" data-testid="input-brand-rrp" />
          <button type="submit" className="btn secondary btn-small" disabled={!validRrp || add.isPending || Number(rrpValue) === openCard.rrp} data-testid="button-brand-rrp">{t('brand.rrp.save')}</button>
          {openCard.rrp && <button type="button" className="btn secondary btn-small" onClick={() => { setRrpInput(''); add.mutate({ data: { kaspiSku: openCard.kaspiSku, clearRrp: true } }); }} data-testid="button-brand-rrp-clear">{t('brand.rrp.clear')}</button>}
        </form>}
        {writer && <div className="rf-brand-card-form">
          <label className="btn secondary btn-small" htmlFor="brand-price-list">{t('brand.priceList.upload')}</label>
          <input id="brand-price-list" className="visually-hidden" type="file" accept=".xlsx,.xls,.csv" onChange={(event) => { void uploadPriceList(event.target.files?.[0]); event.target.value = ''; }} data-testid="input-brand-price-list" />
          <span className="rf-brand-hint">{t('brand.priceList.hint')}</span>
          <InlineStatus tone={importNote?.tone ?? 'success'} compact testId="brand-price-list-status">{importNote?.text ?? ''}</InlineStatus>
        </div>}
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
