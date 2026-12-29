import { setWorkspaceGetter } from '@workspace/api-client-react';

const KEY = 'reflect-workspace';

function read(): string | null {
  try { return window.sessionStorage.getItem(KEY); } catch { return null; }
}

function write(id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(KEY, id);
    else window.sessionStorage.removeItem(KEY);
  } catch { /* memory only */ }
}

let current = read();

/**
 * The workspace this tab works in. The session (a cookie) is shared by every tab and remembers only
 * the workspace opened last, so each tab keeps its own, also over a reload, and names it in every
 * request. null: nothing chosen yet, the session decides.
 */
export const tabWorkspace = {
  get: () => current,
  set(id: string | null) {
    current = id;
    write(id);
  },
  /** Picked but not shown yet: requests stay in the current one, while a page loaded from now on opens this one. */
  choose: write,
};

setWorkspaceGetter(tabWorkspace.get);
