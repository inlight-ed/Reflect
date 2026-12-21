import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Briefcase, Check, ChevronsUpDown, Copy, Link2, Plus, Store, Tag } from 'lucide-react';
import { useLocation } from 'wouter';
import {
  ApiError,
  getGetClientsQueryKey,
  getGetWorkspaceMembersQueryKey,
  useCreateWorkspace,
  useCreateWorkspaceInvite,
  useGetClients,
  useGetWorkspaceMembers,
  useRemoveWorkspaceMember,
  useRenameWorkspace,
  useSetWorkspaceMemberClients,
  useSetWorkspaceMemberRole,
  type Client,
  type WorkspaceInvite,
  type WorkspaceKind,
  type WorkspaceRole,
} from '@workspace/api-client-react';
import { fill, formatDate, useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { SectionTitle } from '@/components/common';
import { BlockError } from '@/components/states';
import { useShownError } from '@/lib/query-state';
import { InlineStatus, SkeletonText } from '@/components/ui';
import { HoldButton } from '@/components/motion';

const ROLES: WorkspaceRole[] = ['OWNER', 'MEMBER', 'VIEWER'];
const KindIcon = ({ kind }: { kind: WorkspaceKind }) => (kind === 'AGENCY' ? <Briefcase size={14} aria-hidden /> : kind === 'BRAND' ? <Tag size={14} aria-hidden /> : <Store size={14} aria-hidden />);
const NAME_LABEL: Record<WorkspaceKind, string> = { SHOP: 'workspace.create.shopName', AGENCY: 'workspace.create.agencyName', BRAND: 'workspace.create.brandName' };
const errorCode = (error: unknown) => (error instanceof ApiError ? (error.data as { error?: string } | undefined)?.error ?? 'generic' : 'generic');

/**
 * The open workspace and the way to the others. Shown above the account in the sidebar; with a
 * single workspace it is just its name, and the list only offers to create an agency, a shop or a brand.
 */
export function WorkspaceSwitcher() {
  const { t } = useI18n();
  const { workspace, workspaces, openWorkspace, enteredWorkspace } = useSession();
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState<WorkspaceKind | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const create = useCreateWorkspace();
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    // Escape closes the list first (not the whole menu around it) and puts focus back on the switcher.
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); setOpen(false); toggle.current?.focus(); } };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', onKey, true); };
  }, [open]);

  if (!workspace) return null;

  const choose = async (id: string) => {
    setOpen(false);
    if (id === workspace.id) return;
    await openWorkspace(id);
    navigate('/overview');
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!creating || !name.trim()) return;
    try {
      await create.mutateAsync({ data: { kind: creating, name: name.trim() } });
      setCreating(null);
      setName('');
      setOpen(false);
      await enteredWorkspace();
      navigate(creating === 'AGENCY' ? '/media-plans' : '/overview');
    } catch (err) {
      setError(t(`workspace.error.${errorCode(err)}`));
    }
  };

  return (
    <div className="ws-switcher" ref={box}>
      <button type="button" ref={toggle} className="ws-current" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls={panelId} data-testid="workspace-switcher">
        <span className="ws-icon"><KindIcon kind={workspace.kind} /></span>
        <span className="ws-text"><strong data-testid="workspace-name">{workspace.name}</strong><small>{t(`workspace.kind.${workspace.kind}`)}{workspace.role === 'VIEWER' ? ` · ${t('workspace.role.VIEWER')}` : ''}</small></span>
        <ChevronsUpDown size={14} aria-hidden />
      </button>
      {open && (
        <div className="ws-menu" id={panelId}>
          <ul className="ws-list">{workspaces.map((item) => (
            <li key={item.id}><button type="button" className={`ws-option ${item.id === workspace.id ? 'active' : ''}`} aria-current={item.id === workspace.id ? 'true' : undefined} onClick={() => void choose(item.id)} data-testid={`workspace-option-${item.kind.toLowerCase()}`}>
              <KindIcon kind={item.kind} /><span>{item.name}<small className="visually-hidden"> · {t(`workspace.kind.${item.kind}`)}</small></span>{item.id === workspace.id && <Check size={14} aria-hidden />}
            </button></li>
          ))}</ul>
          <div className="ws-divider" />
          {creating ? (
            <form className="ws-create" onSubmit={(event) => void submit(event)}>
              <label htmlFor="ws-new-name">{t(NAME_LABEL[creating])}</label>
              <input id="ws-new-name" autoFocus value={name} maxLength={80} onChange={(event) => setName(event.target.value)} data-testid="workspace-new-name" />
              <InlineStatus tone="error" compact testId="workspace-create-error">{error}</InlineStatus>
              <div className="ws-create-actions">
                <button type="submit" className="btn btn-small" disabled={!name.trim() || create.isPending} data-testid="workspace-create-submit">{t('workspace.create.submit')}</button>
                <button type="button" className="btn secondary btn-small" onClick={() => { setCreating(null); setError(''); }}>{t('workspace.cancel')}</button>
              </div>
            </form>
          ) : (
            <>
              <button type="button" className="ws-option" onClick={() => setCreating('AGENCY')} data-testid="workspace-create-agency"><Plus size={14} aria-hidden /><span>{t('workspace.create.agency')}</span></button>
              <button type="button" className="ws-option" onClick={() => setCreating('SHOP')} data-testid="workspace-create-shop"><Plus size={14} aria-hidden /><span>{t('workspace.create.shop')}</span></button>
              <button type="button" className="ws-option" onClick={() => setCreating('BRAND')} data-testid="workspace-create-brand"><Plus size={14} aria-hidden /><span>{t('workspace.create.brand')}</span></button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Which clients of an agency a person sees: every client, or only the ticked ones. `value` is null
 * for all clients. Used for new invitation links and for people already in the agency.
 */
function ClientPicker({ clients, value, onChange, testId }: { clients: Client[]; value: string[] | null; onChange: (value: string[] | null) => void; testId: string }) {
  const { t } = useI18n();
  const some = value !== null;
  const group = `${testId}-mode`;
  return (
    <fieldset className="client-picker" data-testid={testId}>
      <legend>{t('workspace.clients.access')}</legend>
      <label><input type="radio" name={group} checked={!some} onChange={() => onChange(null)} data-testid={`${testId}-all`} /> {t('workspace.clients.all')}</label>
      <label><input type="radio" name={group} checked={some} onChange={() => onChange(value ?? [])} data-testid={`${testId}-some`} /> {t('workspace.clients.selected')}</label>
      {some && (
        <div className="client-picker-list">
          {clients.length === 0 && <small className="hint-text">{t('workspace.clients.none')}</small>}
          {clients.map((client) => (
            <label key={client.id}>
              <input type="checkbox" checked={value.includes(client.id)} onChange={(event) => onChange(event.target.checked ? [...value, client.id] : value.filter((id) => id !== client.id))} data-testid={`${testId}-client-${client.name}`} /> {client.name}
            </label>
          ))}
          <small className="hint-text">{t('workspace.clients.newHint')}</small>
        </div>
      )}
    </fieldset>
  );
}

/** What one person sees, with an owner's way to change it. */
function MemberClients({ value, clients, editable, saving, onSave, testId }: { value: string[] | null; clients: Client[]; editable: boolean; saving: boolean; onSave: (value: string[] | null) => void; testId: string }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string[] | null>(value);
  const known = value === null ? null : value.filter((id) => clients.some((client) => client.id === id));
  const summary = known === null ? t('workspace.clients.all') : known.length === 0 ? t('workspace.clients.nothing') : fill(t('workspace.clients.count'), { count: known.length, total: clients.length });
  return (
    <div className="member-clients">
      <span data-testid={`${testId}-summary`}>{summary}</span>
      {editable && !editing && <button type="button" className="btn btn-small secondary" onClick={() => { setDraft(value); setEditing(true); }} data-testid={`${testId}-edit`}>{t('workspace.clients.change')}</button>}
      {editing && (
        <>
          <ClientPicker clients={clients} value={draft} onChange={setDraft} testId={`${testId}-picker`} />
          <div className="ws-create-actions">
            <button type="button" className="btn btn-small" disabled={saving} onClick={() => { onSave(draft); setEditing(false); }} data-testid={`${testId}-save`}>{t('workspace.save')}</button>
            <button type="button" className="btn btn-small secondary" onClick={() => setEditing(false)}>{t('workspace.cancel')}</button>
          </div>
        </>
      )}
    </div>
  );
}

/** Settings: the workspace's name, its people and invitation links. */
export function TeamSection() {
  const { locale, t } = useI18n();
  const { session, workspace, isOwner, enteredWorkspace } = useSession();
  const queryClient = useQueryClient();
  const members = useGetWorkspaceMembers({ query: { queryKey: getGetWorkspaceMembersQueryKey(), enabled: Boolean(workspace) } });
  const membersError = useShownError(members);
  const setRole = useSetWorkspaceMemberRole();
  const remove = useRemoveWorkspaceMember();
  const rename = useRenameWorkspace();
  const invite = useCreateWorkspaceInvite();
  const setClients = useSetWorkspaceMemberClients();
  const agency = workspace?.kind === 'AGENCY';
  // Only an owner of an agency picks clients, so only then are they loaded.
  const clientsQuery = useGetClients({ query: { queryKey: getGetClientsQueryKey(), enabled: Boolean(workspace) && agency && isOwner } });
  const clients = clientsQuery.data ?? [];
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('MEMBER');
  const [inviteClients, setInviteClients] = useState<string[] | null>(null);
  const [link, setLink] = useState<WorkspaceInvite | null>(null);
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [name, setName] = useState(workspace?.name ?? '');
  const [error, setError] = useState('');
  const [, navigate] = useLocation();
  // Another workspace, or a new name for this one, resets the form.
  const formKey = `${workspace?.id ?? ''}\u0000${workspace?.name ?? ''}`;
  const [formFor, setFormFor] = useState(formKey);
  if (formFor !== formKey) { setFormFor(formKey); setName(workspace?.name ?? ''); setLink(null); setInviteClients(null); }
  if (!workspace) return null;

  const me = session?.user?.id;
  // The only owner cannot leave (the server refuses too); they hand ownership over first.
  const soleOwner = isOwner && (members.data ?? []).filter((member) => member.role === 'OWNER').length <= 1;
  const run = async (action: () => Promise<unknown>) => {
    setError('');
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: getGetWorkspaceMembersQueryKey() });
    } catch (err) {
      setError(t(`workspace.error.${errorCode(err)}`));
    }
  };
  const url = link ? `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/invite/${link.token}` : '';
  const copy = async () => {
    setCopied('idle');
    try { await navigator.clipboard.writeText(url); setCopied('copied'); } catch { setCopied('failed'); }
  };

  return (
    <section className="team" data-testid="team-section">
      <SectionTitle title={t('workspace.team')} note={fill(t('workspace.team.note'), { name: workspace.name })} />
      <div className="card card-pad team-card">
        {isOwner && (
          <form className="team-rename" onSubmit={(event) => { event.preventDefault(); void run(async () => { await rename.mutateAsync({ data: { name: name.trim() } }); await enteredWorkspace(); }); }}>
            <label htmlFor="ws-name">{t('workspace.name')}</label>
            <input id="ws-name" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} data-testid="workspace-rename" />
            {name.trim() && name.trim() !== workspace.name && <button type="submit" className="btn btn-small secondary" disabled={rename.isPending}>{t('workspace.save')}</button>}
          </form>
        )}
        {/* A failed update over a list already on screen keeps it, marked as older. */}
        {membersError ? <BlockError error={membersError} onRetry={members.refetch} what={t('workspace.team')} stale={Boolean(members.data)} refreshing={members.isFetching} testId="team-members-error" /> : null}
        {!members.data ? !membersError && <div className="card-pad" aria-busy="true"><SkeletonText lines={3} /></div>
          : <div className="table-wrap"><table className="data-table" data-testid="team-members">
          <thead><tr><th>{t('workspace.member')}</th><th>{t('workspace.role')}</th>{agency && <th>{t('workspace.clients')}</th>}<th>{t('workspace.joined')}</th><th /></tr></thead>
          <tbody>{(members.data ?? []).map((member) => (
            <tr key={member.userId} data-testid={`member-${member.email}`}>
              <td><strong>{member.name || member.email}</strong>{member.name && <span className="table-sub">{member.email}</span>}</td>
              <td>{isOwner && member.userId !== me
                ? <select aria-label={t('workspace.role')} value={member.role} onChange={(event) => void run(() => setRole.mutateAsync({ userId: member.userId, data: { role: event.target.value as WorkspaceRole } }))} data-testid={`member-role-${member.email}`}>{ROLES.map((role) => <option key={role} value={role}>{t(`workspace.role.${role}`)}</option>)}</select>
                : t(`workspace.role.${member.role}`)}</td>
              {agency && <td><MemberClients value={member.clientIds ?? null} clients={clients} editable={isOwner && member.role !== 'OWNER'} saving={setClients.isPending} onSave={(value) => void run(() => setClients.mutateAsync({ userId: member.userId, data: { clientIds: value } }))} testId={`member-clients-${member.email}`} /></td>}
              <td>{formatDate(member.joinedAt, locale)}</td>
              <td className="team-actions">{member.userId === me
                ? !soleOwner && <HoldButton className="btn-small secondary danger" description={t('workspace.leave.confirm')} onConfirm={() => void run(async () => { await remove.mutateAsync({ userId: member.userId }); await enteredWorkspace(); navigate('/overview'); })} testId="workspace-leave">{t('workspace.leave')}</HoldButton>
                : isOwner && <HoldButton className="btn-small secondary danger" description={fill(t('workspace.remove.confirm'), { name: member.name || member.email })} onConfirm={() => void run(() => remove.mutateAsync({ userId: member.userId }))} testId={`member-remove-${member.email}`}>{t('workspace.remove')}</HoldButton>}</td>
            </tr>
          ))}</tbody>
        </table></div>}
        <p className="hint-text">{t('workspace.roles.help')}</p>
        {isOwner && (
          <div className="team-invite">
            <label htmlFor="invite-role">{t('workspace.invite.role')}</label>
            <select id="invite-role" value={inviteRole} onChange={(event) => { const role = event.target.value as WorkspaceRole; setInviteRole(role); if (role === 'OWNER') setInviteClients(null); setLink(null); }} data-testid="invite-role">{ROLES.map((role) => <option key={role} value={role}>{t(`workspace.role.${role}`)}</option>)}</select>
            {agency && inviteRole !== 'OWNER' && <ClientPicker clients={clients} value={inviteClients} onChange={(value) => { setInviteClients(value); setLink(null); }} testId="invite-clients" />}
            <button type="button" className="btn btn-small" disabled={invite.isPending || (inviteClients !== null && inviteClients.length === 0)} onClick={() => void run(async () => { setCopied('idle'); setLink(await invite.mutateAsync({ data: { role: inviteRole, ...(inviteClients !== null ? { clientIds: inviteClients } : {}) } })); })} data-testid="invite-create"><Link2 size={14} /> {t('workspace.invite.create')}</button>
          </div>
        )}
        {link && (
          <div className="team-link" data-testid="invite-link">
            <input readOnly value={url} aria-label={t('workspace.invite.link')} onFocus={(event) => event.currentTarget.select()} data-testid="invite-url" />
            <button type="button" className="btn btn-small secondary" onClick={() => void copy()} data-testid="invite-copy"><Copy size={14} /> {t('workspace.invite.copy')}</button>
            {copied === 'copied' && <InlineStatus tone="success" compact testId="invite-copy-status">{t('workspace.invite.copied')}</InlineStatus>}
            {copied === 'failed' && <InlineStatus tone="error" compact testId="invite-copy-error">{t('workspace.invite.copyFailed')}</InlineStatus>}
            <small className="hint-text">{fill(t('workspace.invite.note'), { date: formatDate(link.expiresAt, locale) })}</small>
          </div>
        )}
        <InlineStatus tone="error" testId="team-error">{error}</InlineStatus>
      </div>
    </section>
  );
}
