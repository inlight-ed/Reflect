import { and, eq, gt, lt } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { database, hasDatabase } from "./database";
import { hitSharedCounter } from "../middlewares/rate-limit";
import { hashPassword, newToken, sha256, timingDummyHash, verifyPassword } from "./security";
import { insertWorkspace, namedWorkspace, resolveWorkspace } from "./workspaces";

export type SessionUser = { id: string; email: string; name: string | null };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export const SESSION_COOKIE = "reflect_session";
/** The workspace the page shows. Tabs share the session, so each request names its own. */
export const WORKSPACE_HEADER = "x-workspace-id";
const SESSION_DAYS = 30;

export class AuthError extends Error {
  constructor(public code: "EMAIL_TAKEN" | "INVALID_CREDENTIALS" | "WEAK_PASSWORD" | "INVALID_EMAIL" | "ACCOUNTS_UNAVAILABLE" | "TOO_MANY_ATTEMPTS" | "INVALID_RESET_LINK", public retryAfterSeconds?: number) {
    super(code);
  }
}

/** Sign-in attempts allowed for one email address per window; a correct password resets the count. */
export const LOGIN_MAX_ATTEMPTS = 3;
export const LOGIN_WINDOW_MS = 15 * 60_000;
// The key is a hash so the shared counter table never holds addresses. Unknown emails are counted
// in exactly the same way, so the limit reveals nothing about which accounts exist.
const loginKey = (email: string) => `login:${sha256(email)}`;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateCredentials(email: string, password: string) {
  if (!EMAIL_RE.test(email) || email.length > 254) throw new AuthError("INVALID_EMAIL");
  if (password.length < 8 || password.length > 200) throw new AuthError("WEAK_PASSWORD");
}

export async function createSession(userId: string) {
  const { db, sessionsTable } = await database();
  // Housekeeping: drop this user's expired sessions whenever a new one starts.
  await db.delete(sessionsTable).where(and(eq(sessionsTable.userId, userId), lt(sessionsTable.expiresAt, new Date())));
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(sessionsTable).values({ id: sha256(token), userId, expiresAt });
  return { token, expiresAt };
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env["NODE_ENV"] === "production",
    expires: expiresAt,
    path: "/",
  });
}

/** "Анна" or, without a name, the part of the email before @. */
export const personalWorkspaceName = (name: string | null, email: string) => name?.trim() || email.split("@")[0] || "Reflect";

export async function register(emailInput: string, password: string, name?: string) {
  if (!hasDatabase()) throw new AuthError("ACCOUNTS_UNAVAILABLE");
  const email = normalizeEmail(emailInput);
  validateCredentials(email, password);
  const { db, usersTable } = await database();
  const existing = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, email)).limit(1);
  if (existing.length) throw new AuthError("EMAIL_TAKEN");
  const user = { id: randomUUID(), email, passwordHash: await hashPassword(password), name: name?.trim().slice(0, 80) || null };
  // Two sign-ups for the same email at once: the unique index decides and the loser inserts nothing.
  // Every new account starts with its own shop workspace; an agency is created from the switcher.
  const workspaceId = await db.transaction(async (tx) => {
    const inserted = await tx.insert(usersTable).values(user).onConflictDoNothing({ target: usersTable.email }).returning({ id: usersTable.id });
    if (!inserted.length) return undefined;
    return insertWorkspace(tx, user.id, "SHOP", personalWorkspaceName(user.name, email));
  });
  if (!workspaceId) throw new AuthError("EMAIL_TAKEN");
  return { user: { id: user.id, email: user.email, name: user.name }, workspaceId, session: await createSession(user.id) };
}

export async function login(emailInput: string, password: string) {
  if (!hasDatabase()) throw new AuthError("ACCOUNTS_UNAVAILABLE");
  const email = normalizeEmail(emailInput);
  // The attempt is counted before the password is checked, in one atomic statement, so parallel
  // guesses cannot get past the limit. Over the limit the password is not even looked at.
  const attempt = await hitSharedCounter(loginKey(email), LOGIN_WINDOW_MS);
  if (attempt.count > LOGIN_MAX_ATTEMPTS) throw new AuthError("TOO_MANY_ATTEMPTS", Math.max(1, Math.ceil((attempt.resetAt - Date.now()) / 1000)));
  const { db, usersTable } = await database();
  const [row] = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1);
  if (!row) {
    await verifyPassword(password, await timingDummyHash());
    throw new AuthError("INVALID_CREDENTIALS");
  }
  if (!(await verifyPassword(password, row.passwordHash))) throw new AuthError("INVALID_CREDENTIALS");
  await clearLoginAttempts(email);
  return { user: { id: row.id, email: row.email, name: row.name }, session: await createSession(row.id) };
}

async function clearLoginAttempts(email: string) {
  const { db, rateLimitsTable } = await database();
  await db.delete(rateLimitsTable).where(eq(rateLimitsTable.key, loginKey(email)));
}

/** Ends every session of the user (all browsers and devices). Returns how many were ended. */
export async function logoutEverywhere(userId: string) {
  const { db, sessionsTable } = await database();
  const removed = await db.delete(sessionsTable).where(eq(sessionsTable.userId, userId)).returning({ id: sessionsTable.id });
  return removed.length;
}

export async function logout(token: string | undefined) {
  if (!token || !hasDatabase()) return;
  const { db, sessionsTable } = await database();
  await db.delete(sessionsTable).where(eq(sessionsTable.id, sha256(token)));
}

/** Signing in, up and out are about the account, so a workspace that is gone must not block them. */
const isAccountRequest = (req: Request) => req.method === "POST" && /^\/api\/auth\//.test(req.baseUrl + req.path);

/**
 * Reads the session cookie and attaches req.user with the workspace the request works in: the one it
 * names in X-Workspace-Id, or without the header the one the session remembers. A named workspace
 * the person is not a member of is answered with 409 before any route, never replaced by another.
 * No session, or one that is unknown or expired, is a guest. When the database cannot say, the request
 * ends with 503: a guest is shown demo figures, and a signed-in person must never take those for their own.
 */
export async function attachUser(req: Request, res: Response, next: NextFunction) {
  if (req.user) return next();
  const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
  if (!token || !hasDatabase()) return next();
  try {
    const { db, sessionsTable, usersTable } = await database();
    const sessionHash = sha256(token);
    const [row] = await db
      .select({ id: usersTable.id, email: usersTable.email, name: usersTable.name, workspaceId: sessionsTable.workspaceId })
      .from(sessionsTable)
      .innerJoin(usersTable, eq(usersTable.id, sessionsTable.userId))
      .where(and(eq(sessionsTable.id, sessionHash), gt(sessionsTable.expiresAt, new Date())))
      .limit(1);
    if (row) {
      // Resolved before anything is attached: a request is either fully signed in, with a
      // workspace, or anonymous.
      const named = req.get(WORKSPACE_HEADER);
      const workspace = named === undefined
        ? await resolveWorkspace(row.id, row.workspaceId, personalWorkspaceName(row.name, row.email))
        : await namedWorkspace(row.id, named);
      if (!workspace && !isAccountRequest(req)) {
        res.status(409).json({ error: "WORKSPACE_CHANGED" });
        return;
      }
      req.user = { id: row.id, email: row.email, name: row.name };
      req.sessionHash = sessionHash;
      req.workspace = workspace;
    }
  } catch (err) {
    req.log?.error({ err }, "Session lookup failed");
    res.setHeader("Retry-After", 5);
    res.status(503).json({ error: "TEMPORARILY_UNAVAILABLE" });
    return;
  }
  next();
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: "UNAUTHORIZED" });
    return;
  }
  next();
}

/**
 * Cookie-authenticated writes must come from our own page. Browsers always send Origin
 * on cross-site POSTs, so a mismatch is rejected; requests without Origin (curl, tests) pass.
 */
export function sameOriginWrites(req: Request, res: Response, next: NextFunction) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  const origin = req.get("origin");
  if (!origin) return next();
  const allowed = (process.env["ALLOWED_ORIGINS"] ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  const host = req.get("x-forwarded-host") ?? req.get("host");
  try {
    if (new URL(origin).host === host || allowed.includes(origin)) return next();
  } catch {
    // fall through
  }
  res.status(403).json({ error: "FORBIDDEN_ORIGIN" });
}
