import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { getGetExternalMediaQueryKey, useCreateExternalCampaign, useGetExternalMedia, type PartnerCampaignImpact } from '@workspace/api-client-react';
import { fill, formatCurrency, formatDate, formatNumber, useI18n } from '@/lib/i18n';
import { ConfidenceDisclosure, EmptyState, ErrorState, Hint, LoadingState, PageFrame, PageHead, SectionTitle, SummaryCard, demoSource, statusLabel } from '@/components/common';
import { KpiGrid, KpiTile } from '@/components/kpi';
import { Link } from 'wouter';
import { useDemoParams } from '@/lib/demo-report';
import { useSession } from '@/lib/session';
import { Badge, Button, Card, CardHeader, Dialog, InlineStatus, TextField, useToast } from '@/components/ui';
import { TOTAL_SERIES } from '@/lib/sales-report';
import { Delta } from '@/components/delta';

type CampaignForm = { name: string; channel: string; startDate: string; endDate: string; budget: string; objective: string };
const emptyForm: CampaignForm = { name: '', channel: '', startDate: '', endDate: '', budget: '', objective: '' };

export default function ExternalMediaPage() {
  const { locale, t } = useI18n();
  const { signedIn } = useSession();
  const query = useGetExternalMedia(useDemoParams());
  const queryClient = useQueryClient();
  const createCampaign = useCreateExternalCampaign();
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState<CampaignForm>(emptyForm);
  const [formError, setFormError] = useState('');
  // Until the viewer picks one, the first campaign is selected (and stays selected when more are added).
  const first = query.data?.impacts?.[0]?.campaignId ?? query.data?.campaigns?.[0]?.id;
  if (!selectedId && first) setSelectedId(first);
  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState error={query.error} onRetry={query.refetch} source={query.data?.source} />;
  const data = query.data;
  const campaigns = Array.isArray(data.campaigns) ? data.campaigns : [];
  const selectedCampaign = campaigns.find((campaign) => campaign.id === selectedId);
  const selectedImpact = (data.impacts ?? []).find((impact) => impact.campaignId === selectedId) ?? null;
  const incremental = selectedImpact?.incremental ?? null;
  const partnerOrders = selectedImpact?.partnerOrders;
  const closeModal = () => { setModalOpen(false); setFormError(''); };
  const submitCampaign = () => {
    if (!form.name.trim() || !form.channel.trim() || !form.startDate || !form.endDate || !form.objective.trim() || form.budget === '') { setFormError(t('Заполните все поля перед добавлением кампании.')); return; }
    if (form.endDate < form.startDate) { setFormError(t('Дата окончания не может быть раньше даты начала.')); return; }
    createCampaign.mutate({ data: { ...form, budget: Number(form.budget) } }, {
      onSuccess: (campaign) => {
        // Only after the API has confirmed: the dialog that started it is gone, so the confirmation is a toast.
        setModalOpen(false); setForm(emptyForm); setFormError(''); setSelectedId(campaign.id);
        toast.success(t('Кампания добавлена в ленту медиа.'), { key: 'campaign-created', testId: 'status-campaign-created' });
        void queryClient.invalidateQueries({ queryKey: getGetExternalMediaQueryKey() });
      },
      onError: () => setFormError(t('Не удалось добавить кампанию. Проверьте подключение и повторите попытку.')),
    });
  };
  return (
    <PageFrame>
      <PageHead title="Внешние медиа" lead="Понимайте, что меняет продажи." subtitle="События кампаний в разрезе до / во время / после." source={data.source ?? demoSource} mode={data.mode} refreshedAt={data.mode === 'DEMO' ? data.refreshedAt : undefined /* for a workspace the API sends the moment of the request, not a data update */} action={signedIn
        ? <Button icon={<Plus />} onClick={() => setModalOpen(true)} data-testid="button-add-campaign">{t('Добавить кампанию')}</Button>
        : <Link href="/register" className="rf-button rf-button--secondary" title={t('media.signin')}><Plus aria-hidden />{t('Добавить кампанию')}</Link>} />
      <div className="grid split-7-5 media-split">
        <Card padding="none">
          <CardHeader title={t('Реестр кампаний')} meta={fill(t('media.campaignsCount'), { count: campaigns.length })} />
          {campaigns.length ? <div className="table-wrap table-scroll"><table className="data-table selectable"><thead><tr><th className="col-wrap">{t('Кампания')}</th><th>{t('Канал')}</th><th>{t('Даты')}</th><th className="num">{t('Бюджет')}</th><th>{t('Статус')}</th></tr></thead><tbody>{campaigns.map((campaign) => (
            <tr key={campaign.id} onClick={() => setSelectedId(campaign.id)} className={campaign.id === selectedId ? 'selected-row' : ''} data-testid={`row-campaign-${campaign.id}`}>
              <td className="col-wrap"><button type="button" className="row-link" onClick={(event) => { event.stopPropagation(); setSelectedId(campaign.id); }} aria-pressed={campaign.id === selectedId} data-testid={`button-campaign-${campaign.id}`}>{campaign.name}</button><span className="table-sub">{t(campaign.objective)}</span></td><td>{t(campaign.channel)}</td><td>{formatDate(campaign.startDate, locale)} – {formatDate(campaign.endDate, locale)}</td><td className="num">{formatCurrency(campaign.budget, locale)}</td><td><Badge>{t(statusLabel(campaign.status))}</Badge></td>
            </tr>
          ))}</tbody></table></div> : <EmptyState label="кампаний" />}
        </Card>
        {data.insight ? <SummaryCard insight={data.insight} compact /> : <Card padding="default"><EmptyState label="market signal" /></Card>}
      </div>
      <SectionTitle title={<>{t('Разбор эффекта')}{selectedCampaign ? ` / ${selectedCampaign.name}` : ''}</>} note={typeof selectedImpact?.confidence === 'number' ? <>{t('оценка влияния · уверенность')} {selectedImpact.confidence}%</> : undefined} />
      <Card padding="none">
        {selectedImpact ? <>
          <CardHeader title={t('До / во время / после')} meta={t(data.effectSource === 'PARTNER_REPORT' ? 'media.partners.meta' : 'GMV и рост заказов')} />
          {selectedImpact.noEstimate && <div className="rf-card__body"><InlineStatus tone="info" announce="none" testId="impact-no-estimate">{t(`media.noEstimate.${selectedImpact.noEstimate}`)}</InlineStatus></div>}
          {partnerOrders ? <PartnerImpact impact={partnerOrders} confidence={selectedImpact.confidence} /> : selectedImpact.noEstimate && !selectedImpact.periods?.length ? null : Array.isArray(selectedImpact.periods) ? <div className="table-wrap table-scroll"><table className="data-table"><thead><tr><th>{t('Период')}</th><th className="num"><Hint term="GMV">GMV</Hint></th><th className="num">{t('Заказы')}</th><th className="num">{t('Единицы')}</th><th className="num"><Hint term="AOV">{t('Средний чек')}</Hint></th><th className="num">{t('Рост')}</th></tr></thead><tbody>{selectedImpact.periods.map((period, index) => <tr key={`${period.label}-${index}`}><td>{t(period.label)}{period.partial && <span className="table-sub">{fill(t('media.partialDays'), { days: period.days ?? 0, planned: period.plannedDays ?? 0 })}</span>}</td><td className="num">{formatCurrency(period.gmv, locale)}</td><td className="num">{formatNumber(period.orders, locale)}</td><td className="num">{formatNumber(period.units, locale)}</td><td className="num">{formatCurrency(period.aov, locale)}</td><td className="num"><Delta pct={period.growth} /></td></tr>)}</tbody></table></div> : <EmptyState label="breakdown" />}
          {incremental !== null && <div className="rf-card__body impact-totals"><KpiGrid columns={3}>
            <KpiTile size="sm" label={t('Базовый GMV')} value={typeof selectedImpact.baseline === 'number' ? formatCurrency(selectedImpact.baseline, locale) : null} />
            <KpiTile size="sm" label={t('Дополнительный GMV')} value={formatCurrency(incremental, locale)} valueTone={incremental < 0 ? 'negative' : undefined} estimated testId="impact-incremental" />
            <KpiTile size="sm" label={<Hint term="confidence">{t('action.confidence')}</Hint>} value={`${selectedImpact.confidence}%`} />
          </KpiGrid></div>}
          {selectedImpact.confidenceBasis && <div className="rf-card__body impact-basis"><ConfidenceDisclosure basis={selectedImpact.confidenceBasis} testId="reveal-impact-confidence" /></div>}
        </> : <EmptyState label="impact" message={t(selectedCampaign?.status === 'PLANNED' ? 'media.noImpact' : 'Для этой кампании разбор эффекта ещё не рассчитан. Он появится, когда накопятся данные о продажах до, во время и после кампании.')} />}
      </Card>
      <CampaignModal open={modalOpen} form={form} setForm={setForm} error={formError} pending={createCampaign.isPending} onClose={closeModal} onSubmit={submitCampaign} />
    </PageFrame>
  );
}

/** The effect in orders from the partners' report, with who is counted and who is not. Never money. */
function PartnerImpact({ impact, confidence }: { impact: PartnerCampaignImpact; confidence: number | null }) {
  const { locale, t } = useI18n();
  const list = (names: string[]) => {
    const shown = names.slice(0, 5).map((name) => (name === TOTAL_SERIES ? t('Всего') : name)).join(', ');
    return names.length > 5 ? fill(t('media.partners.more'), { names: shown, count: names.length - 5 }) : shown;
  };
  const total = impact.partners[0] === TOTAL_SERIES;
  return <>
    <div className="table-wrap table-scroll"><table className="data-table" data-testid="partner-impact-table"><thead><tr><th>{t('Период')}</th><th className="num">{t('Заказы')}</th><th className="num">{t('media.partners.perDay')}</th><th className="num">{t('Рост')}</th></tr></thead><tbody>{impact.periods.map((period) => <tr key={period.label}><td>{t(period.label)}{period.partial && <span className="table-sub">{fill(t('media.partialDays'), { days: period.days, planned: period.plannedDays })}</span>}</td><td className="num">{formatNumber(period.orders, locale)}</td><td className="num">{formatNumber(period.perDay, locale)}</td><td className="num"><Delta pct={period.growth} /></td></tr>)}</tbody></table></div>
    <div className="rf-card__body impact-totals"><KpiGrid columns={3}>
      <KpiTile size="sm" label={t('media.partners.baseline')} value={formatNumber(impact.baseline, locale)} />
      <KpiTile size="sm" label={t('media.partners.incremental')} value={formatNumber(impact.incremental, locale)} valueTone={impact.incremental < 0 ? 'negative' : undefined} estimated testId="impact-partner-incremental" />
      <KpiTile size="sm" label={<Hint term="confidence">{t('action.confidence')}</Hint>} value={`${confidence}%`} />
    </KpiGrid></div>
    <div className="rf-card__body"><p className="section-note standalone" data-testid="impact-partner-source">{[
      total ? fill(t('media.partners.sourceTotal'), { file: impact.fileName }) : fill(t('media.partners.source'), { file: impact.fileName, partners: list(impact.partners) }),
      impact.leftOut.length > 0 && fill(t('media.partners.leftOut'), { partners: list(impact.leftOut) }),
    ].filter(Boolean).join(' ')}</p></div>
  </>;
}

const CAMPAIGN_FORM_ID = 'campaign-form';

/** The form only: overlay, focus, Escape, scroll lock and look come from the shared Dialog. */
function CampaignModal({ open, form, setForm, error, pending, onClose, onSubmit }: { open: boolean; form: CampaignForm; setForm: (next: CampaignForm) => void; error: string; pending: boolean; onClose: () => void; onSubmit: () => void }) {
  const { t } = useI18n();
  const update = (key: keyof CampaignForm, value: string) => setForm({ ...form, [key]: value });
  return <Dialog
    open={open}
    onClose={onClose}
    pending={pending}
    title={t('Добавить событие кампании')}
    description={t('Зафиксируйте момент, когда внешний спрос вошёл в рынок.')}
    closeLabel={t('Закрыть')}
    closeTestId="button-close-campaign-modal"
    data-testid="dialog-campaign"
    actions={<>
      <Button variant="secondary" onClick={onClose} data-testid="button-cancel-campaign">{t('Отмена')}</Button>
      <Button type="submit" form={CAMPAIGN_FORM_ID} pending={pending} data-testid="button-submit-campaign">{pending ? t('Добавляем…') : t('Добавить кампанию')}</Button>
    </>}
  >
    <form id={CAMPAIGN_FORM_ID} className="campaign-form" onSubmit={(event) => { event.preventDefault(); if (!pending) onSubmit(); }}>
      <TextField id="campaign-name" label={t('Название кампании')} maxLength={120} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder={t('Июньский всплеск продаж')} data-testid="input-campaign-name" />
      <div className="grid grid-2">
        <TextField id="campaign-channel" label={t('Канал')} maxLength={60} value={form.channel} onChange={(event) => update('channel', event.target.value)} placeholder="Telegram" data-testid="input-campaign-channel" />
        <TextField id="campaign-objective" label={t('Цель')} maxLength={160} value={form.objective} onChange={(event) => update('objective', event.target.value)} placeholder={t('Захват спроса')} data-testid="input-campaign-objective" />
      </div>
      <div className="grid grid-2">
        <TextField id="campaign-start" label={t('Дата начала')} type="date" value={form.startDate} onChange={(event) => update('startDate', event.target.value)} data-testid="input-campaign-start" />
        <TextField id="campaign-end" label={t('Дата окончания')} type="date" min={form.startDate || undefined} value={form.endDate} onChange={(event) => update('endDate', event.target.value)} data-testid="input-campaign-end" />
      </div>
      <TextField id="campaign-budget" label={t('Бюджет')} type="number" inputMode="numeric" min="0" step="1000" value={form.budget} onChange={(event) => update('budget', event.target.value)} placeholder="0" data-testid="input-campaign-budget" />
      <InlineStatus tone="error" compact testId="error-campaign-form">{error}</InlineStatus>
    </form>
  </Dialog>;
}
