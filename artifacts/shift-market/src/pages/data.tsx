import { useMemo, useRef, useState, type DragEvent } from 'react';
import { CheckCircle2, FileSpreadsheet, Loader2, UploadCloud } from 'lucide-react';
import { Link } from 'wouter';
import { ApiError, importData, isWorkspaceRefused, useGetDataStatus, WORKSPACE_HEADER } from '@workspace/api-client-react';
import { formatDate, formatNumber, formatTime, useI18n } from '@/lib/i18n';
import { buildRows, FIELDS, importChunks, missingRequired, readFile, remap, type Dataset, type SheetCandidate } from '@/lib/importer';
import { useSession } from '@/lib/session';
import { downloadTemplate } from '@/lib/template';
import { BlockError, EmptyState, PageFrame, PageHead, SectionTitle, useText } from '@/components/common';
import { KpiGrid, KpiTile } from '@/components/kpi';
import { Button, Card, InlineStatus, Select, SkeletonMetric } from '@/components/ui';
import { useShownError } from '@/lib/query-state';
import { ProgressBar } from '@/components/motion';

type Item = { id: string; order: number; fileName: string; candidate: SheetCandidate; state: 'ready' | 'importing' | 'done' | 'error'; message?: string; progress?: { done: number; total: number } };
const CHUNK = 5000;

export default function DataPage() {
  const { locale, t } = useI18n();
  const text = useText();
  const { signedIn, refresh, workspace } = useSession();
  const status = useGetDataStatus({ query: { enabled: signedIn, queryKey: ['/api/data/status'] } });
  // Hooks stay above the sign-in check below: signing in re-renders this same component.
  const statusError = useShownError(status);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState<Array<{ id: string; name: string }>>([]);
  const input = useRef<HTMLInputElement>(null);
  const nextOrder = useRef(0);

  if (!signedIn) {
    return <PageFrame><PageHead title={t('data.title')} subtitle={t('data.subtitle')} /><Card padding="default"><EmptyState label="data" message={t('data.signin')} /><div className="center-actions"><Link href="/login" className="rf-button rf-button--primary">{t('landing.cta.login')}</Link></div></Card></PageFrame>;
  }

  const update = (id: string, patch: Partial<Item>) => setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const addFiles = async (files: FileList | File[]) => {
    setError('');
    // Files are parsed in a Web Worker, so the page stays responsive; show which ones are still being read.
    // Cards keep the order the files were chosen in, whichever finishes parsing first.
    await Promise.all(Array.from(files).map(async (file) => {
      const order = nextOrder.current++;
      const id = `${file.name}-${order}`;
      setReading((current) => [...current, { id, name: file.name }]);
      try {
        const candidates = await readFile(file);
        setItems((current) => [...current, ...candidates.map((candidate, index) => ({ id: `${id}-${candidate.sheet}-${index}`, order: order + index / 1000, fileName: file.name, candidate, state: 'ready' as const }))].sort((a, b) => a.order - b.order));
      } catch (err) {
        setError(t(err instanceof Error ? err.message : 'import.error.generic'));
      } finally {
        setReading((current) => current.filter((entry) => entry.id !== id));
      }
    }));
  };

  const runImport = async (item: Item) => {
    const dataset = item.candidate.dataset;
    if (!dataset) return;
    const built = buildRows(item.candidate);
    const rows = built.orders ?? built.products ?? built.ads ?? [];
    if (!rows.length) {
      update(item.id, { state: 'error', message: t('import.error.NO_VALID_ROWS') });
      return;
    }
    update(item.id, { state: 'importing', progress: { done: 0, total: rows.length } });
    const { chunks, merged } = importChunks(built, CHUNK);
    let accepted = merged;
    let done = 0;
    // A large file goes in parts: all of them to the workspace it was started in, even if another is opened meanwhile.
    const request = workspace ? { headers: { [WORKSPACE_HEADER]: workspace.id } } : undefined;
    let skipped = built.valid < item.candidate.rows.length ? item.candidate.rows.length - built.valid : 0;
    try {
      for (const part of chunks) {
        const body = dataset === 'ORDERS' ? { kind: dataset, fileName: item.fileName.slice(0, 200), orders: part as never } : dataset === 'PRODUCTS' ? { kind: dataset, fileName: item.fileName.slice(0, 200), products: part as never } : { kind: dataset, fileName: item.fileName.slice(0, 200), ads: part as never };
        const result = await importData(body, request);
        accepted += result.accepted;
        skipped += result.skipped;
        done += part.length;
        update(item.id, { progress: { done: done + merged, total: rows.length } });
      }
      update(item.id, { state: 'done', message: text('data.imported', { accepted, skipped }) });
      await refresh();
    } catch (err) {
      if (isWorkspaceRefused(err)) void refresh();
      const code = err instanceof ApiError && (err.data as { error?: string } | undefined)?.error;
      update(item.id, { state: 'error', message: t(code === 'NO_VALID_ROWS' ? 'import.error.NO_VALID_ROWS' : 'import.error.generic') });
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
  };


  const summary = status.data;
  return (
    <PageFrame>
      <PageHead title={t('data.title')} subtitle={t('data.subtitle')} action={<Button variant="secondary" icon={<FileSpreadsheet />} onClick={() => void downloadTemplate(locale)} data-testid="button-template">{t('data.template')}</Button>} />
      <div
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        data-testid="dropzone"
      >
        <UploadCloud size={28} aria-hidden />
        <p className="dropzone-title">{t('data.drop')}</p>
        <p className="dropzone-hint">{t('data.drop.hint')}</p>
        <Button onClick={() => input.current?.click()}>{t('data.choose')}</Button>
        <input ref={input} type="file" multiple accept=".csv,.xlsx,.xls,.txt" className="visually-hidden-input" onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.currentTarget.value = ''; }} data-testid="input-data-file" />
        <p className="dropzone-hint">{t('data.template.hint')}</p>
      </div>
      <InlineStatus tone="error" className="import-error">{error}</InlineStatus>
      {reading.map((entry) => <Card padding="default" className="import-reading" role="status" key={entry.id} data-testid="import-reading"><Loader2 size={16} className="spin" aria-hidden /><span>{text('data.reading', { name: entry.name })}</span></Card>)}

      {items.filter((item) => item.state === 'ready' && item.candidate.dataset && !missingRequired(item.candidate).length).length > 1 && (
        <div className="import-all"><Button onClick={() => { void (async () => { for (const item of items.filter((entry) => entry.state === 'ready' && entry.candidate.dataset && !missingRequired(entry.candidate).length)) await runImport(item); })(); }} data-testid="button-import-all">{t('data.importAll')}</Button></div>
      )}
      {items.map((item) => <ImportCard key={item.id} item={item} onChange={(candidate) => update(item.id, { candidate, state: 'ready', message: undefined })} onImport={() => void runImport(item)} onRemove={() => setItems((current) => current.filter((other) => other.id !== item.id))} />)}

      <SectionTitle title={t('data.summary')} />
      {/* Loading shows the cards' outline and a failure says so: never a made-up 0. A failed update over
          figures already on screen keeps them, marked as older. */}
      {statusError ? <BlockError error={statusError} onRetry={status.refetch} what={t('data.summary')} stale={Boolean(summary)} refreshing={status.isFetching} testId="data-summary-error" /> : null}
      {!summary ? !statusError && <div className="grid grid-3" aria-busy="true" data-testid="data-summary-loading"><SkeletonMetric /><SkeletonMetric /><SkeletonMetric /></div>
        : <>
      <KpiGrid columns={3}>
        <KpiTile label={t('data.kind.ORDERS')} value={formatNumber(summary.orders, locale)} note={t('data.summary.orders')} />
        <KpiTile label={t('data.kind.PRODUCTS')} value={formatNumber(summary.products, locale)} note={t('data.summary.products')} />
        <KpiTile label={t('data.kind.ADS')} value={formatNumber(summary.ads, locale)} note={t('data.summary.ads')} />
      </KpiGrid>
      {summary.firstOrderAt && summary.lastOrderAt && <p className="section-note standalone">{text('data.summary.range', { from: summary.firstOrderAt.slice(0, 10), to: summary.lastOrderAt.slice(0, 10) })}</p>}

      <SectionTitle title={t('data.history')} />
      <Card padding="none" className="table-wrap">
        {summary.imports.length ? <table className="data-table"><thead><tr><th>{t('Дата')}</th><th>{t('data.col.what')}</th><th>{t('data.col.source')}</th><th className="num">{t('data.col.rows')}</th></tr></thead><tbody>
          {summary.imports.map((row) => <tr key={row.id}><td>{formatDate(row.createdAt, locale)} {formatTime(row.createdAt, locale)}</td><td>{t(`data.kind.${row.kind}`)}<span className="table-sub">{row.fileName ?? ''}</span></td><td>{t(`data.source.${row.source}`)}</td><td className="num">{formatNumber(row.rows, locale)}</td></tr>)}
        </tbody></table> : <EmptyState label="imports" message={t('onboarding.step1.body')} />}
      </Card>
      </>}
    </PageFrame>
  );
}

function ImportCard({ item, onChange, onImport, onRemove }: { item: Item; onChange: (candidate: SheetCandidate) => void; onImport: () => void; onRemove: () => void }) {
  const { t } = useI18n();
  const text = useText();
  const { candidate } = item;
  const missing = missingRequired(candidate);
  // Rebuilding rows is O(rows); do it only when the mapping changes, not on every progress update.
  const built = useMemo(() => (candidate.dataset ? buildRows(candidate) : { valid: 0 }), [candidate]);
  const fields = candidate.dataset ? FIELDS[candidate.dataset] : [];
  const busy = item.state === 'importing';
  return (
    <Card as="section" padding="default" className={`import-card ${item.state}`} data-testid="import-card">
      <div className="import-head">
        <div>
          <strong>{item.fileName}</strong>
          <span className="table-sub">{t('data.sheet')}: {candidate.sheet} · {text('data.rows', { count: candidate.rows.length })}</span>
        </div>
        <Select id={`kind-${item.id}`} className="import-kind" size="sm" label={`${candidate.dataset ? t('data.detected') : t('data.unrecognised')}${candidate.isKaspi ? ` · ${t('data.kaspi')}` : ''}`}
          value={candidate.dataset ?? ''} disabled={busy || item.state === 'done'} onChange={(event) => onChange(event.target.value ? remap(candidate, event.target.value as Dataset) : { ...candidate, dataset: undefined })} data-testid="select-dataset"
          placeholder={t('data.skip')} options={(['ORDERS', 'PRODUCTS', 'ADS'] as Dataset[]).map((dataset) => ({ value: dataset, label: t(`data.kind.${dataset}`) }))} />
      </div>
      {candidate.dataset && item.state !== 'done' && (
        <details className="mapping" open={missing.length > 0}>
          <summary>{t('data.mapping')}</summary>
          <div className="mapping-grid">
            {fields.map((field) => (
              <Select key={field.key} className="mapping-row" size="sm" label={<>{t(`field.${field.key}`)}{field.required && <em> · {t('data.required')}</em>}</>}
                value={candidate.mapping[field.key] ?? ''} onChange={(event) => onChange({ ...candidate, mapping: { ...candidate.mapping, [field.key]: event.target.value || undefined } })} disabled={busy} data-testid={`map-${field.key}`}
                placeholder={t('data.mapping.none')} options={candidate.headers.map((header) => ({ value: header, label: header }))} />
            ))}
          </div>
        </details>
      )}
      {item.state !== 'done' && !missing.length && Boolean(built.withoutCode) && (
        <InlineStatus tone="warning" announce="none" className="import-warning" title={text('data.noOrderCode.title', { count: built.withoutCode! })} testId="import-no-order-code">{t('data.noOrderCode.body')}</InlineStatus>
      )}
      <div className="import-foot">
        {item.state === 'done' ? <span className="positive"><span className="success-pop"><CheckCircle2 size={14} /></span> {item.message}</span>
          : item.state === 'error' ? <span className="negative" role="alert">{item.message}</span>
          : busy && item.progress ? <span>{text('data.importing', { done: item.progress.done, total: item.progress.total })}</span>
          : missing.length ? <span className="negative">{text('data.missing', { fields: missing.map((key) => t(`field.${key}`)).join(', ') })}</span>
          : candidate.dataset ? <span>{text('data.preview', { count: built.valid })}</span> : <span className="neutral">{t('data.unrecognised')}</span>}
        <div className="import-buttons">
          {item.state !== 'done' && <Button variant="secondary" onClick={onRemove} disabled={busy}>{t('Отмена')}</Button>}
          {item.state !== 'done' && candidate.dataset && <Button onClick={onImport} disabled={missing.length > 0 || built.valid === 0} pending={busy} data-testid="button-import">{t('data.import')}</Button>}
        </div>
      </div>
      {busy && item.progress && <ProgressBar value={item.progress.done / Math.max(1, item.progress.total)} label={text('data.importing', { done: item.progress.done, total: item.progress.total })} />}
    </Card>
  );
}
