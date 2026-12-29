import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetSessionQueryKey, useGetSession, useLogoutAccount, useOpenWorkspace, type SessionState, type Workspace } from '@workspace/api-client-react';
import { useShownError } from '@/lib/query-state';

const DEMO_KEY = 'reflect-demo';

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
  /** After creating or joining a workspace (the server already opened it). */
  enteredWorkspace: () => Promise<void>;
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

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const query = useGetSession({ query: { queryKey: getGetSessionQueryKey(), staleTime: 30_000 } });
  const logout = useLogoutAccount();
  const open = useOpenWorkspace();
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
    try { window.sessionStorage.removeItem(DEMO_KEY); } catch { /* nothing stored */ }
    setDemoFlag(null);
  }, []);
  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries();
  }, [queryClient]);
  const signOut = useCallback(async () => {
    await logout.mutateAsync();
    leaveDemo();
    queryClient.clear();
    await query.refetch();
  }, [logout, leaveDemo, queryClient, query]);

  // Another workspace means other data everywhere: drop every cached answer, then reload the session.
  const enteredWorkspace = useCallback(async () => {
    queryClient.clear();
    await query.refetch();
  }, [queryClient, query]);
  const openWorkspace = useCallback(async (id: string) => {
    await open.mutateAsync({ workspaceId: id });
    await enteredWorkspace();
  }, [open, enteredWorkspace]);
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
