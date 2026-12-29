/**
 * PostgreSQL closing connections (a restart, a failover) must not end the process. Only connections
 * this test opened are cut off.
 */
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import { eq, sql } from "drizzle-orm";
import { createDb } from "@workspace/db/client";
import { createSession, register } from "../lib/auth";
import { database } from "../lib/database";
import { sha256 } from "../lib/security";
import { deleteAccountForTests } from "./helpers";

const URL_ = process.env["DATABASE_URL"];
const pid = async (db: { execute: ReturnType<typeof createDb>["execute"] }) => Number((await db.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)).rows[0]!.pid);
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

describe("losing a database connection", () => {
  it("an error on an idle connection is reported, not thrown", () => {
    const seen: Error[] = [];
    const db = createDb("postgres://nobody:nothing@127.0.0.1:1/none", (error) => seen.push(error));
    const lost = new Error("terminating connection due to administrator command");
    db.$client.emit("error", lost);
    assert.deepEqual(seen, [lost]);
  });

  it("without a callback the default line names no connection details", (t) => {
    const lines: unknown[][] = [];
    t.mock.method(console, "error", (...parts: unknown[]) => { lines.push(parts); });
    const db = createDb("postgres://nobody:top-secret@127.0.0.1:1/none");
    db.$client.emit("error", Object.assign(new Error("terminating connection"), { code: "57P01", client: { password: "top-secret" } }));
    assert.equal(lines.length, 1);
    assert.ok(lines[0]!.every((part) => typeof part === "string"));
    assert.ok(!lines[0]!.join(" ").includes("top-secret"));
  });

  describe("with PostgreSQL", { skip: URL_ ? false : "set DATABASE_URL to run database tests" }, () => {
    const admin = URL_ ? createDb(URL_) : undefined!;
    const ids: string[] = [];
    let server: Server | undefined;
    after(async () => {
      for (const id of ids) await deleteAccountForTests(id);
      server?.close();
      server?.closeAllConnections();
      await admin?.$client.end();
      await (await database()).db.$client.end();
    });
    const cut = async (backend: number) => {
      await admin.execute(sql`select pg_terminate_backend(pid) from pg_stat_activity where pid = ${backend} and datname = current_database()`);
      await settle();
    };

    it("the next query runs on a new connection after an idle one was closed", async () => {
      const seen: Error[] = [];
      const db = createDb(URL_!, (error) => seen.push(error));
      const first = await pid(db);
      await cut(first);
      assert.equal(seen.length, 1);
      assert.notEqual(await pid(db), first);
      await db.$client.end();
    });

    it("a connection closed inside a transaction fails that transaction only", async () => {
      const db = createDb(URL_!, () => undefined);
      await assert.rejects(db.transaction(async (tx) => {
        await cut(await pid(tx));
        await tx.execute(sql`select 1`);
      }));
      assert.ok(await pid(db));
      await db.$client.end();
    });

    it("an unknown or expired session is a guest, not an outage", async () => {
      const { user } = await register(`outage-${Date.now()}@example.kz`, "password-123");
      ids.push(user.id);
      const { token } = await createSession(user.id);
      const { default: app } = await import("../app");
      server = app.listen(0, "127.0.0.1");
      await new Promise((resolve) => server!.once("listening", resolve));
      const me = async (value: string) => {
        const response = await fetch(`http://127.0.0.1:${(server!.address() as AddressInfo).port}/api/auth/me`, { headers: { cookie: `reflect_session=${value}` } });
        return { status: response.status, user: ((await response.json()) as { user?: { id: string } }).user?.id };
      };
      assert.deepEqual(await me(token), { status: 200, user: user.id });
      assert.deepEqual(await me("unknown"), { status: 200, user: undefined });
      const { db, sessionsTable } = await database();
      await db.update(sessionsTable).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessionsTable.id, sha256(token)));
      assert.deepEqual(await me(token), { status: 200, user: undefined });
    });
  });
});
