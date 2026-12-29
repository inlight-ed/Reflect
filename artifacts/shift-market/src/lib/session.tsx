import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, getGetSessionQueryKey, getSession, isWorkspaceRefused, onWorkspaceRefused, openWorkspace as openOnServer, useGetSession, useLogoutAccount, WORKSPACE_HEADER, type SessionState, type Workspace } from '@workspace/api-client-react';
import { tabWorkspace } from '@/lib/tab-workspace';
import { useShownError } from '@/lib/query-state';

const DEMO_KEY = 'reflect-demo';
/** The partners' report uploaded in the demo: kept in this tab until the demo is left, never sent. */
export const DEMO_REPORT_KEY = 'reflect-demo-partner-report';

/** A store sees its own orders and ads; a brand that sells through retail chains and resellers sees partners, seller prices and media. */
export type DemoKind = 'shop' | 'brand';

type SessionContextValue = {
  session: SessionState | undefined;
  loading: boolean;
  /** The first session check failed: whether the person is signed in is not known. Null once there is an answer. */
  sessionError: unknown;
  retrySession: () => Promise<unknown>;
  signedIn: boolean;
  demo: boolean;
  /** Which demo is open; meaningful only while demo is true. */
  demoKind: DemoKind;
  enterDemo: (kind?: DemoKind) => void;
  leaveDemo: () => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  /** The open workspace (a shop or an agency) and every workspace the person can open. */
  workspace: Workspace | undefined;
  workspaces: Workspace[];
  /** Viewers only read: no imports, edits, connections or syncs. */
  canEdit: boolean;
  /** A viewer of the whole workspace is the agency's client: the report and nothing else (owner decision, 28.12.2026). A viewer limited to some clients keeps their media plans. */
  reportOnly: boolean;
  isOwner: boolean;
  /** Opens another workspace; every page reloads its data for it. */
  openWorkspace: (id: string) => Promise<void>;
  /** After creating or joining a workspace: shows it. null (after leaving one or signing in): the one the server picks. */
  enteredWorkspace: (id: string | null) => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

/** '1' is the store demo (the value older tabs stored), 'brand' the brand demo. */
function readDemo(): DemoKind | null {
  try {
    const value = window.sessionStorage.getItem(DEMO_KEY);
    return value === 'brand' ? 'brand' : value === '1' ? 'shop' : null;
  } catch {
    return null;
  }
}

const SESSION_KEY = getGetSessionQueryKey();
/** The call names its workspace itself, so a refusal comes back to the caller instead of onWorkspaceRefused. */
const inWorkspace = (id: string) => ({ headers: { [WORKSPACE_HEADER]: id } });
/** Asks for the workspace the session remembers, whatever this tab shows. */
const inRemembered = inWorkspace('');

export function SessionProvider({ children, onWorkspaceLost }: { children: ReactNode; /** The person was removed from the workspace this tab showed; another one is open now. */ onWorkspaceLost?: () => void }) {
  const queryClient = useQueryClient();
  // Another workspace means other data everywhere: every cached answer but the session is dropped.
  const dropData = useCallback(() => queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== SESSION_KEY[0] }), [queryClient]);
  // The tab stays in its own workspace when another tab opens a different one. If the person has lost
  // access to it, the session's workspace opens instead.
  const loadSession = async ({ signal }: { signal: AbortSignal }) => {
    const id = tabWorkspace.get();
    let next: SessionState;
    try {
      next = await getSession({ signal, ...inWorkspace(id ?? '') });
    } catch (error) {
      if (!id || !isWorkspaceRefused(error)) throw error;
      next = await getSession({ signal, ...inRemembered });
      // Opened another workspace while this answer was on its way: that choice stands.
      if (!signal.aborted && tabWorkspace.get() === id) {
        dropData();
        tabWorkspace.set(null);
        if (next.user) onWorkspaceLost?.();
      }
    }
    if (!signal.aborted && (tabWorkspace.get() === null || !next.user)) tabWorkspace.set(next.workspace?.id ?? null);
    return next;
  };
  const query = useGetSession({ query: { queryKey: SESSION_KEY, queryFn: loadSession, staleTime: 30_000 } });
  const logout = useLogoutAccount();
  const [demoFlag, setDemoFlag] = useState(readDemo);
  const signedIn = Boolean(query.data?.user);
  // A failed refresh keeps the earlier answer, and the person stays signed in.
  const shownError = useShownError(query);
  const sessionError = query.data ? null : shownError;

  const enterDemo = useCallback((kind: DemoKind = 'shop') => {
    try { window.sessionStorage.setItem(DEMO_KEY, kind === 'brand' ? 'brand' : '1'); } catch { /* memory only */ }
    setDemoFlag(kind);
  }, []);
  const leaveDemo = useCallback(() => {
    try { window.sessionStorage.removeItem(DEMO_KEY); window.sessionStorage.removeItem(DEMO_REPORT_KEY); } catch { /* nothing stored */ }
    setDemoFlag(null);
  }, []);
  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries();
  }, [queryClient]);
  const signOut = useCallback(async () => {
    await logout.mutateAsync();
    leaveDemo();
    tabWorkspace.set(null);
    queryClient.clear();
    await query.refetch();
  }, [logout, leaveDemo, queryClient, query]);

  // The new session is loaded first and then replaces everything at once, so the page never shows one
  // workspace while its requests already go to another.
  const enteredWorkspace = useCallback(async (id: string | null) => {
    const next = await getSession(inWorkspace(id ?? ''));
    await queryClient.cancelQueries({ queryKey: SESSION_KEY });
    tabWorkspace.set(next.workspace?.id ?? null);
    dropData();
    queryClient.setQueryData(SESSION_KEY, next);
  }, [queryClient, dropData]);
  // Any other request can be the first to learn that the person was removed from the workspace. Many
  // can at once: the first one moves the tab, and answers about a workspace it has left are ignored.
  const moving = useRef(false);
  useEffect(() => {
    onWorkspaceRefused((id) => {
      if (moving.current || tabWorkspace.get() !== id) return;
      moving.current = true;
      // If this fails too (offline), the tab keeps its workspace and the next refused request tries again.
      void enteredWorkspace(null).then(() => onWorkspaceLost?.(), () => undefined).finally(() => { moving.current = false; });
    });
    return () => onWorkspaceRefused(null);
  }, [enteredWorkspace, onWorkspaceLost]);
  const openWorkspace = useCallback(async (id: string) => {
    tabWorkspace.choose(id);
    try {
      await openOnServer(id, inWorkspace(id));
      await enteredWorkspace(id);
    } catch (error) {
      // Only an answer from the server takes the choice back. A request cut off by leaving the page does not:
      // the page loaded next opens what was picked.
      if (error instanceof ApiError) tabWorkspace.choose(tabWorkspace.get());
      throw error;
    }
  }, [enteredWorkspace]);
  const workspace = query.data?.workspace;

  const value = useMemo<SessionContextValue>(() => ({
    session: query.data,
    loading: query.isLoading,
    sessionError,
    retrySession: query.refetch,
    signedIn,
    demo: !signedIn && demoFlag !== null,
    demoKind: demoFlag ?? 'shop',
    enterDemo,
    leaveDemo,
    signOut,
    refresh,
    workspace,
    workspaces: query.data?.workspaces ?? [],
    canEdit: signedIn && workspace?.role !== 'VIEWER',
    reportOnly: signedIn && workspace?.role === 'VIEWER' && !workspace.restricted,
    isOwner: workspace?.role === 'OWNER',
    openWorkspace,
    enteredWorkspace,
  }), [query.data, query.isLoading, query.refetch, sessionError, signedIn, demoFlag, enterDemo, leaveDemo, signOut, refresh, workspace, openWorkspace, enteredWorkspace]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}

/** The brand demo or a BRAND workspace: the app speaks of partners and seller prices, not a store's orders. */
export function useIsBrand() {
  const { demo, demoKind, workspace } = useSession();
  return demo ? demoKind === 'brand' : workspace?.kind === 'BRAND';
}
