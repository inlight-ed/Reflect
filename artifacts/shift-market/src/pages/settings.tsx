import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, CircleDot, Database, LogOut, MonitorSmartphone, RefreshCw, Unplug, UploadCloud } from 'lucide-react';
import { Link } from 'wouter';
import { getGetIntegrationsQueryKey, getGetSyncRunsQueryKey, useDeleteConnection, useGetIntegrations, useGetSyncRuns, useLogoutEverywhere, useSaveConnection, useSyncConnection, type Connection, type ConnectionKind, type IntegrationStatus, type SyncRun } from '@workspace/api-client-react';
import { fill, formatDate, formatNumber, formatTime, useI18n } from '@/lib/i18n';
import { useShownError } from '@/lib/query-state';
import { useSession } from '@/lib/session';
import { EmptyState, ErrorState, LoadingState, MissingValue, PageFrame, PageHead, SectionTitle, demoSource, statusLabel, useText, BlockError } from '@/components/common';
import { TeamSection } from '@/components/workspace';
import { HoldButton } from '@/components/motion';
import { Button, Card, InlineStatus, TextField } from '@/components/ui';

const needsUrl = (kind: ConnectionKind) => kind === 'REDSTAT_MCP' || kind === 'CUSTOM_MCP';
const canSync = (kind: ConnectionKind) => kind === 'KASPI_API' || kind === 'MOYSKLAD';

function ConnectionCard({ connection }: { connection: Connection }) {
  const { locale, sourceT, t } = useI18n();
  const text = useText();
  const { refresh } = useSession();
  const queryClient = useQueryClient();
  const save = useSaveConnection();
  const sync = useSyncConnection();
  const remove = useDeleteConnection();
  const [url, setUrl] = useState(connection.url ?? '');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');
  const kind = connection.kind;
  // The helper under the key and the form error are announced with the fields they are about (C01-09).
  const hintId = `secret-hint-${kind}`;
  const errorId = `connection-error-${kind}`;
  const invalid = error ? { 'aria-invalid': true, 'aria-describedby': errorId } : {};
  const after = async () => { await queryClient.invalidateQueries({ queryKey: getGetIntegrationsQueryKey() }); await refresh(); };
  const submit = () => {
    setError('');
    if ((needsUrl(kind) && !url.trim()) || (!connection.secretHint && !secret.trim() && !needsUrl(kind))) { setError(t('conn.error.input')); return; }
    save.mutate({ kind, data: { ...(url.trim() ? { url: url.trim() } : {}), ...(secret.trim() ? { secret: secret.trim() } : {}) } }, { onSuccess: () => { setSecret(''); void after(); }, onError: () => setError(t('conn.error.input')) });
  };
  const status = connection.status;
  const syncing = status === 'SYNCING';
  const busy = save.isPending || sync.isPending || remove.isPending || syncing;
  // One primary action per card (C01-10): connecting until the source is connected, then updating its data.
  // Saving a new key stays available as a secondary action; disconnecting stays destructive.
  const showSync = (status === 'CONNECTED' || syncing) && canSync(kind);
  return (
    <Card as="section" padding="default" className={`connection-card ${status.toLowerCase()}`} data-testid={`connection-${kind.toLowerCase()}`}>
      <div className="connection-head">
        <div><h3>{t(`conn.${kind}.title`)}</h3><p>{t(`conn.${kind}.body`)}</p></div>
        <span className={`connection-status ${status === 'CONNECTED' ? '' : status === 'ERROR' ? 'error' : 'idle'}`}>
          {status === 'CONNECTED' ? <CheckCircle2 size={13} /> : status === 'ERROR' ? <AlertTriangle size={13} /> : <CircleDot size={13} />} {t(`conn.status.${status}`)}
        </span>
      </div>
      {connection.detail && status !== 'NOT_CONNECTED' && <p className={`connection-detail ${status === 'ERROR' ? 'negative' : ''}`} role="status">{sourceT(connection.detail)}</p>}
      <form className="connection-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        {needsUrl(kind) && <TextField id={`url-${kind}`} label={t('conn.url')} type="url" inputMode="url" placeholder="https://" value={url} maxLength={500} onChange={(event) => setUrl(event.target.value)} {...invalid} data-testid={`input-url-${kind.toLowerCase()}`} />}
        {/* The saved-key helper and the form error are announced with the field (C01-09). */}
        <TextField id={`secret-${kind}`} label={t('conn.secret')} type="password" autoComplete="off" value={secret} maxLength={4096} onChange={(event) => setSecret(event.target.value)} placeholder={connection.secretHint ?? ''}
          aria-invalid={error ? true : undefined} aria-describedby={[connection.secretHint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined}
          data-testid={`input-secret-${kind.toLowerCase()}`} />
        {connection.secretHint && <small className="hint-text" id={hintId} data-testid={`hint-secret-${kind.toLowerCase()}`}>{text('conn.secret.saved', { hint: connection.secretHint })}</small>}
        <InlineStatus tone="error" compact id={errorId} testId={`error-connection-${kind.toLowerCase()}`}>{error}</InlineStatus>
        <div className="connection-actions">
          <Button type="submit" variant={showSync ? 'secondary' : 'primary'} disabled={busy} pending={save.isPending} data-testid={`button-save-${kind.toLowerCase()}`}>{save.isPending ? t('conn.saving') : t('conn.save')}</Button>
          {showSync && <Button icon={<RefreshCw className={syncing ? 'spin' : undefined} />} disabled={busy} onClick={() => sync.mutate({ kind }, { onSuccess: () => void queryClient.invalidateQueries({ queryKey: getGetIntegrationsQueryKey() }) })} data-testid={`button-sync-${kind.toLowerCase()}`}>{syncing || sync.isPending ? t('conn.syncing') : t('conn.sync')}</Button>}
          {status !== 'NOT_CONNECTED' && <HoldButton className="secondary danger" disabled={busy} description={t('conn.remove.confirm')} onConfirm={() => remove.mutate({ kind }, { onSuccess: () => { setSecret(''); void after(); } })} testId={`button-remove-${kind.toLowerCase()}`}><Unplug size={14} /> {t('conn.remove')}</HoldButton>}
        </div>
      </form>
      <div className="connection-meta">
        {connection.lastSyncAt && <span>{text('conn.lastSync', { time: `${formatDate(connection.lastSyncAt, locale)} ${formatTime(connection.lastSyncAt, locale)}` })}</span>}
        {connection.imported !== undefined && <span>{text('conn.imported', { count: formatNumber(connection.imported, locale) })}</span>}
        {connection.tools && connection.tools.length > 0 && <span>{text('conn.tools', { tools: connection.tools.slice(0, 8).map((tool) => tool.name).join(', ') })}</span>}
      </div>
    </Card>
  );
}

function SyncRunLog({ runs }: { runs: SyncRun[] }) {
  const { locale, sourceT, t } = useI18n();
  const seconds = (run: SyncRun) => (run.finishedAt ? Math.max(1, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000)) : null);
  return <>
    <SectionTitle title={t('conn.runs.title')} note={t('conn.runs.note')} />
    <Card padding="none" className="table-wrap" data-testid="sync-runs"><table className="data-table">
      <thead><tr><th>{t('Дата')}</th><th>{t('conn.runs.source')}</th><th>{t('conn.runs.result')}</th><th className="num">{t('conn.runs.rows')}</th><th className="num">{t('conn.runs.duration')}</th></tr></thead>
      <tbody>{runs.map((run) => <tr key={run.id}>
        <td>{formatDate(run.startedAt, locale)} {formatTime(run.startedAt, locale)}</td>
        <td>{t(`conn.${run.kind}.title`)}</td>
        <td className={run.status === 'FAILED' ? 'negative' : run.status === 'DONE' ? 'positive' : 'neutral'}>{t(`conn.runs.${run.status}`)}{run.detail && <span className="table-sub">{sourceT(run.detail)}</span>}</td>
        <td className="num">{run.rows === null || run.rows === undefined ? <MissingValue reason="notProvided" /> : formatNumber(run.rows, locale)}</td>
        <td className="num">{seconds(run) === null ? <MissingValue reason="notProvided" /> : `${formatNumber(seconds(run)!, locale)} ${t('conn.runs.sec')}`}</td>
      </tr>)}</tbody>
    </table></Card>
  </>;
}

export default function SettingsPage() {
  const { locale, sourceT, safeT, t } = useI18n();
  const text = useText();
  const { signedIn, session, signOut, refresh } = useSession();
  // While a sync runs in the background, poll until every connection settles.
  const query = useGetIntegrations({ query: { queryKey: getGetIntegrationsQueryKey(), refetchInterval: (current) => (current.state.data?.connections?.some((connection) => connection.status === 'SYNCING') ? 2000 : false) } });
  const runs = useGetSyncRuns({ query: { queryKey: getGetSyncRunsQueryKey(), enabled: signedIn } });
  const runsError = useShownError(runs);
  const logoutAll = useLogoutEverywhere();
  const syncingCount = (query.data?.connections ?? []).filter((connection) => connection.status === 'SYNCING').length;
  const previousSyncing = useRef(syncingCount);
  useEffect(() => {
    // A sync just finished: new orders or stock change every page, so refresh everything.
    if (previousSyncing.current > syncingCount) void refresh();
    else if (syncingCount > previousSyncing.current) void runs.refetch();
    previousSyncing.current = syncingCount;
  }, [syncingCount, refresh, runs]);
  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const data = query.data;
  const demoIntegrations = [data.kaspi, data.redstat, ...(Array.isArray(data.media) ? data.media : [])].filter(Boolean) as IntegrationStatus[];
  return <PageFrame>
    <PageHead title="Настройки" lead="Connect the signal, keep the edge." subtitle="Every connector is explicit about whether the view is live or a demo snapshot." source={signedIn ? undefined : demoSource} />
    {signedIn ? (
      <>
        <Card padding="default" className="account-row">
          <span>{text('settings.account.email', { email: session?.user?.email ?? '' })}</span>
          <div className="account-actions">
            <Link href="/data" className="rf-button rf-button--secondary"><UploadCloud aria-hidden />{t('nav.data')}</Link>
            <Button variant="secondary" icon={<LogOut />} onClick={() => void signOut()} data-testid="button-logout">{t('auth.logout')}</Button>
            <HoldButton className="secondary danger" disabled={logoutAll.isPending} description={t('settings.logoutAll.confirm')} onConfirm={() => logoutAll.mutate(undefined, { onSuccess: () => void signOut().catch(() => window.location.assign('/')) })} testId="button-logout-all"><MonitorSmartphone size={14} /> {t('settings.logoutAll')}</HoldButton>
          </div>
        </Card>
        <TeamSection />
        <SectionTitle title={t('settings.connections')} note={t('settings.connections.note')} />
        <div className="connection-grid">{(data.connections ?? []).map((connection) => <ConnectionCard key={connection.kind} connection={connection} />)}</div>
        {/* A failed update keeps the log already on screen, marked as older. */}
        {runsError ? <BlockError error={runsError} onRetry={runs.refetch} what={t('conn.runs.title')} stale={Boolean(runs.data?.length)} refreshing={runs.isFetching} testId="sync-log-error" /> : null}
        {runs.data && runs.data.length > 0 && <SyncRunLog runs={runs.data} />}
      </>
    ) : (
      <>
        <Card padding="default" className="summary settings-policy"><div className="summary-top"><span className="signal-mark"><Database size={14} aria-hidden /></span><h2 className="summary-title">{t('Demo data is never disguised as live.')}</h2></div><p className="summary-body">{t('settings.signinForConnections')}</p><div className="summary-foot"><Link href="/register" className="rf-button rf-button--primary">{t('landing.cta.start')}</Link><Link href="/login" className="rf-button rf-button--secondary">{t('landing.cta.login')}</Link></div></Card>
        <SectionTitle title={t('Connector status')} note={fill(t('settings.sourcesCount'), { count: formatNumber(demoIntegrations.length, locale) })} />
        <div className="integration-list">{demoIntegrations.length ? demoIntegrations.map((integration, index) => (
          <div className="integration-row" key={`${integration.name}-${index}`} data-testid={`row-integration-${integration.name}`}>
            <div className="integration-left"><span className="integration-icon">{integration.name[0]}</span><div><div className="integration-name">{integration.name}</div><div className="integration-detail">{sourceT(integration.detail)}</div></div></div>
            <div className={`connection-status ${integration.status === 'DEMO' ? 'demo' : integration.status === 'ERROR' ? 'error' : 'idle'}`}>{integration.status === 'DEMO' ? <CircleDot size={13} /> : <AlertTriangle size={13} />} {t(statusLabel(integration.status))} <span className="dim">·</span> {safeT(integration.source)}</div>
          </div>
        )) : <Card padding="default"><EmptyState label="integrations" /></Card>}</div>
      </>
    )}
  </PageFrame>;
}
