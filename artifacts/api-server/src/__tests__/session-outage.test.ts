/**
 * The API with a database that does not answer (a closed port), needs no PostgreSQL. A signed-in
 * person must be told so, never treated as a guest: a guest gets demo figures.
 */
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";

process.env["DATABASE_URL"] = "postgres://nobody:nothing@127.0.0.1:1/none";
const { default: app } = await import("../app");

describe("the database does not answer", () => {
  let server: Server;
  let base = "";
  before(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  after(() => { server.close(); server.closeAllConnections(); });
  const call = (path: string, cookie?: string, init: RequestInit = {}) =>
    fetch(`${base}${path}`, { ...init, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) } });
  const SESSION = "reflect_session=some-session-token";

  it("a request with a session gets 503 before any route", async () => {
    for (const [method, path] of [["GET", "/auth/me"], ["GET", "/shift-market/dashboard"], ["GET", "/shift-market/products"], ["POST", "/data/import"], ["POST", "/shift-market/ask"]] as const) {
      const response = await call(path, SESSION, { method, body: method === "POST" ? "{}" : undefined });
      assert.equal(response.status, 503, `${method} ${path}`);
      assert.deepEqual(await response.json(), { error: "TEMPORARILY_UNAVAILABLE" });
      assert.ok(Number(response.headers.get("retry-after")) > 0, `${method} ${path} says when to try again`);
    }
  });

  it("a guest still sees the demo", async () => {
    assert.equal((await call("/shift-market/dashboard")).status, 200);
    assert.deepEqual(await (await call("/auth/me")).json(), { accountsEnabled: true, hasData: false });
  });

  it("the health checks give their own answer, with a session cookie or without", async () => {
    for (const cookie of [undefined, SESSION]) {
      assert.equal((await call("/healthz", cookie)).status, 200);
      const ready = await call("/readyz", cookie);
      assert.deepEqual([ready.status, await ready.json()], [503, { status: "unavailable", database: "error" }]);
    }
  });
});
