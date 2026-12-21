import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { getGetExternalMediaQueryKey, useCreateExternalCampaign, useGetExternalMedia } from '@workspace/api-client-react';
import { formatCurrency, formatDate, formatNumber, useI18n } from '@/lib/i18n';
import { ConfidenceDisclosure, EmptyState, ErrorState, Hint, LoadingState, PageFrame, PageHead, SectionTitle, SummaryCard, demoSource, statusLabel } from '@/components/common';
import { KpiGrid, KpiTile } from '@/components/kpi';
import { Link } from 'wouter';
import { useSession } from '@/lib/session';
import { Button, Dialog, InlineStatus, useToast } from '@/components/ui';
import { Delta } from '@/components/delta';

type CampaignForm = { name: string; channel: string; startDate: string; endDate: string; budget: string; objective: string };
const emptyForm: CampaignForm = { name: '', channel: '', startDate: '', endDate: '', budget: '', objective: '' };
const statusTone: Record<string, string> = { ACTIVE: 'tag-scale', PLANNED: 'tag-optimize', COMPLETE: 'tag-keep' };

export default function ExternalMediaPage() {
  const { locale, t } = useI18n();
  const { signedIn } = useSession();
  const query = useGetExternalMedia();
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
      <PageHead eyebrow="Спрос за пределами Kaspi" title="Внешние медиа" lead="Понимайте, что меняет продажи." subtitle="События кампаний в разрезе до / во время / после." source={data.source ?? demoSource} mode={data.mode} refreshedAt={data.mode === 'DEMO' ? data.refreshedAt : undefined /* for a workspace the API sends the moment of the request, not a data update */} action={signedIn ? <button className="btn" onClick={() => setModalOpen(true)} data-testid="button-add-campaign"><Plus size={14} /> {t('Добавить кампанию')}</button> : <Link href="/register" className="btn secondary" title={t('media.signin')}><Plus size={14} /> {t('Добавить кампанию')}</Link>} />
      <div className="grid split-7-5 media-split">
        <div className="card">
          <div className="card-header"><span className="card-title">{t('Реестр кампаний')}</span><span className="card-kicker">{campaigns.length} {t('событий')}</span></div>
          {campaigns.length ? <div className="table-wrap table-scroll"><table className="data-table selectable"><thead><tr><th className="col-wrap">{t('Кампания')}</th><th>{t('Канал')}</th><th>{t('Даты')}</th><th className="num">{t('Бюджет')}</th><th>{t('Статус')}</th></tr></thead><tbody>{campaigns.map((campaign) => (
            <tr key={campaign.id} onClick={() => setSelectedId(campaign.id)} className={campaign.id === selectedId ? 'selected-row' : ''} data-testid={`row-campaign-${campaign.id}`}>
              <td className="col-wrap"><button type="button" className="row-link" onClick={(event) => { event.stopPropagation(); setSelectedId(campaign.id); }} aria-pressed={campaign.id === selectedId} data-testid={`button-campaign-${campaign.id}`}>{campaign.name}</button><span className="table-sub">{t(campaign.objective)}</span></td><td>{t(campaign.channel)}</td><td>{formatDate(campaign.startDate, locale)} — {formatDate(campaign.endDate, locale)}</td><td className="num">{formatCurrency(campaign.budget, locale)}</td><td><span className={`status-tag ${statusTone[campaign.status] ?? 'tag-keep'}`}>{t(statusLabel(campaign.status))}</span></td>
            </tr>
          ))}</tbody></table></div> : <EmptyState label="кампаний" />}
        </div>
        {data.insight ? <SummaryCard insight={data.insight} compact /> : <div className="card"><EmptyState label="market signal" /></div>}
      </div>
      <SectionTitle title={<>{t('Разбор эффекта')}{selectedCampaign ? ` / ${selectedCampaign.name}` : ''}</>} note={selectedImpact ? <>{t('оценка влияния · уверенность')} {selectedImpact.confidence}%</> : undefined} />
      <div className="card">
        {selectedImpact ? <>
          <div className="card-header"><span className="card-title">{t('До / во время / после')}</span><span className="card-kicker">{t('GMV и рост заказов')}</span></div>
          {Array.isArray(selectedImpact.periods) ? <div className="table-wrap table-scroll"><table className="data-table"><thead><tr><th>{t('Период')}</th><th className="num"><Hint term="GMV">GMV</Hint></th><th className="num">{t('Заказы')}</th><th className="num">{t('Единицы')}</th><th className="num"><Hint term="AOV">{t('Средний чек')}</Hint></th><th className="num">{t('Рост')}</th></tr></thead><tbody>{selectedImpact.periods.map((period, index) => <tr key={`${period.label}-${index}`}><td>{t(period.label)}</td><td className="num">{formatCurrency(period.gmv, locale)}</td><td className="num">{formatNumber(period.orders, locale)}</td><td className="num">{formatNumber(period.units, locale)}</td><td className="num">{formatCurrency(period.aov, locale)}</td><td className="num"><Delta pct={period.growth} /></td></tr>)}</tbody></table></div> : <EmptyState label="breakdown" />}
          <div className="card-pad impact-totals"><KpiGrid columns={3}>
            <KpiTile size="sm" label={t('Базовый GMV')} value={formatCurrency(selectedImpact.baseline, locale)} />
            <KpiTile size="sm" label={t('Дополнительный GMV')} value={formatCurrency(selectedImpact.incremental, locale)} estimated />
            <KpiTile size="sm" label={<Hint term="confidence">{t('УВЕРЕННОСТЬ')}</Hint>} value={`${selectedImpact.confidence}%`} />
          </KpiGrid></div>
          <div className="card-pad impact-basis"><ConfidenceDisclosure basis={selectedImpact.confidenceBasis} testId="reveal-impact-confidence" /></div>
        </> : <EmptyState label="impact" message={t(selectedCampaign?.status === 'PLANNED' ? 'media.noImpact' : 'Для этой кампании разбор эффекта ещё не рассчитан. Он появится, когда накопятся данные о продажах до, во время и после кампании.')} />}
      </div>
      <CampaignModal open={modalOpen} form={form} setForm={setForm} error={formError} pending={createCampaign.isPending} onClose={closeModal} onSubmit={submitCampaign} />
    </PageFrame>
  );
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
      <div className="field"><label htmlFor="campaign-name">{t('Название кампании')}</label><input id="campaign-name" maxLength={120} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder={t('Июньский всплеск продаж')} data-testid="input-campaign-name" /></div>
      <div className="grid grid-2"><div className="field"><label htmlFor="campaign-channel">{t('Канал')}</label><input id="campaign-channel" maxLength={60} value={form.channel} onChange={(event) => update('channel', event.target.value)} placeholder="Telegram" data-testid="input-campaign-channel" /></div><div className="field"><label htmlFor="campaign-objective">{t('Цель')}</label><input id="campaign-objective" maxLength={160} value={form.objective} onChange={(event) => update('objective', event.target.value)} placeholder={t('Захват спроса')} data-testid="input-campaign-objective" /></div></div>
      <div className="grid grid-2"><div className="field"><label htmlFor="campaign-start">{t('Дата начала')}</label><input id="campaign-start" type="date" value={form.startDate} onChange={(event) => update('startDate', event.target.value)} data-testid="input-campaign-start" /></div><div className="field"><label htmlFor="campaign-end">{t('Дата окончания')}</label><input id="campaign-end" type="date" min={form.startDate || undefined} value={form.endDate} onChange={(event) => update('endDate', event.target.value)} data-testid="input-campaign-end" /></div></div>
      <div className="field"><label htmlFor="campaign-budget">{t('Бюджет')}</label><input id="campaign-budget" type="number" inputMode="numeric" min="0" step="1000" value={form.budget} onChange={(event) => update('budget', event.target.value)} placeholder="0" data-testid="input-campaign-budget" /></div>
      <InlineStatus tone="error" compact testId="error-campaign-form">{error}</InlineStatus>
    </form>
  </Dialog>;
}
