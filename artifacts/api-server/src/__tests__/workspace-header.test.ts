/**
 * Runs against a live API like isolation.test.ts (TEST_API_URL, skipped otherwise). Two browser tabs
 * share one session, so each request names the workspace its page shows in X-Workspace-Id. Checks that
 * the named workspace is the one used, with the person's role in it, and that a workspace the person
 * is not in is refused instead of being replaced by another one.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

const BASE = process.env["TEST_API_URL"];
const skip = BASE ? false : "set TEST_API_URL to run API workspace header tests";
const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
/** Own address, so these sign-ups do not use up the limit of the other API tests. */
const ADDRESS = `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

type Answer = { status: number; json: any; text: string }; // eslint-disable-line @typescript-eslint/no-explicit-any

class Person {
  cookie = "";
  /** `workspace` undefined sends no header, the way older pages and scripts do. */
  async call(method: string, path: string, options: { body?: unknown; workspace?: string } = {}): Promise<Answer> {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ADDRESS,
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(options.workspace === undefined ? {} : { "x-workspace-id": options.workspace }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const set = response.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0]!;
    const text = await response.text();
    let json: unknown = text;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: response.status, json, text };
  }
  async register(tag: string) {
    assert.equal((await this.call("POST", "/auth/register", { body: { email: `header-${tag}-${stamp}@example.kz`, password: "password-123" } })).status, 201);
    return (await this.call("GET", "/auth/me")).json as { user: { id: string }; workspace: { id: string } };
  }
  async create(kind: string, name: string) {
    const created = await this.call("POST", "/workspaces", { body: { kind, name: `${name} ${stamp}` } });
    assert.equal(created.status, 201);
    return created.json.id as string;
  }
}

const products = (sku: string) => ({ kind: "PRODUCTS", products: [{ sku, name: sku }] });
const changed = (answer: Answer) => assert.deepEqual([answer.status, answer.json], [409, { error: "WORKSPACE_CHANGED" }]);

describe("the workspace named by a request", { skip }, () => {
  const owner = new Person();
  const guest = new Person();
  const stranger = new Person();
  let shopA = "";
  let shopB = "";
  let agency = "";
  let guestShop = "";
  let guestId = "";
  let strangerShop = "";
  let ownClient = "";
  const count = async (person: Person, workspace: string) => (await person.call("GET", "/data/status", { workspace })).json.products as number;
  const invite = async (body: object) => (await owner.call("POST", "/workspace/invites", { workspace: agency, body })).json.token as string;

  before(async () => {
    shopA = (await owner.register("owner")).workspace.id;
    agency = await owner.create("AGENCY", "Агентство");
    ownClient = (await owner.call("POST", "/clients", { body: { name: `Клиент ${stamp}` } })).json.id;
    shopB = await owner.create("SHOP", "Магазин Б");
    const me = await guest.register("guest");
    guestShop = me.workspace.id;
    guestId = me.user.id;
    strangerShop = (await stranger.register("stranger")).workspace.id;
  });

  it("an import from tab 1 lands in the workspace tab 1 shows, not in the one tab 2 opened", async () => {
    // The session remembers shop B: it was opened last, in another tab.
    assert.equal((await owner.call("GET", "/auth/me")).json.workspace.id, shopB);
    assert.equal((await owner.call("POST", "/data/import", { workspace: shopA, body: products(`A-${stamp}`) })).status, 200);
    assert.deepEqual([await count(owner, shopA), await count(owner, shopB)], [1, 0]);
  });

  it("the session answer is about the named workspace and does not move the other tab", async () => {
    assert.equal((await owner.call("GET", "/auth/me", { workspace: shopA })).json.workspace.id, shopA);
    assert.equal((await owner.call("GET", "/auth/me")).json.workspace.id, shopB, "without the header the session decides, as before");
  });

  it("a workspace the person is not in, or a malformed id, is refused and nothing is written", async () => {
    const strangerBefore = await count(stranger, strangerShop);
    for (const workspace of [strangerShop, "", "not-an-id", `${shopA}, ${shopB}`, "00000000-0000-4000-8000-000000000000"]) {
      changed(await owner.call("GET", "/auth/me", { workspace }));
      changed(await owner.call("GET", "/shift-market/dashboard", { workspace }));
      changed(await owner.call("POST", "/data/import", { workspace, body: products(`X-${stamp}`) }));
      changed(await owner.call("POST", "/clients", { workspace, body: { name: "X" } }));
      changed(await owner.call("POST", "/workspaces", { workspace, body: { kind: "SHOP", name: "X" } }));
    }
    assert.deepEqual([await count(owner, shopA), await count(owner, shopB), await count(stranger, strangerShop)], [1, 0, strangerBefore]);
    assert.equal((await owner.call("GET", "/workspaces")).json.length, 3, "no workspace was created");
  });

  it("the viewer's report-only limit follows the named workspace, not the remembered one", async () => {
    assert.equal((await guest.call("POST", `/invites/${await invite({ role: "VIEWER" })}/accept`)).status, 200);
    // Remembered: the agency (viewer). Named: their own shop (owner).
    assert.equal((await guest.call("POST", "/data/import", { workspace: guestShop, body: products(`G-${stamp}`) })).status, 200);
    assert.equal((await guest.call("GET", "/shift-market/products", { workspace: guestShop })).status, 200);
    // Remembered: their own shop. Named: the agency.
    assert.equal((await guest.call("POST", `/workspaces/${guestShop}/open`)).status, 200);
    const closed = await guest.call("GET", "/shift-market/products", { workspace: agency });
    assert.deepEqual([closed.status, closed.json], [403, { error: "REPORT_ONLY" }]);
    assert.equal((await guest.call("POST", "/data/import", { workspace: agency, body: products(`G2-${stamp}`) })).status, 403);
    assert.equal((await guest.call("PATCH", "/workspace", { workspace: agency, body: { name: "Захват" } })).status, 403);
    assert.equal(await count(guest, guestShop), 1);
  });

  it("the limit to some clients follows the named workspace too", async () => {
    assert.equal((await owner.call("PUT", `/workspace/members/${guestId}`, { workspace: agency, body: { role: "MEMBER" } })).status, 204);
    assert.equal((await owner.call("PUT", `/workspace/members/${guestId}/clients`, { workspace: agency, body: { clientIds: [ownClient] } })).status, 204);
    const limited = await guest.call("GET", "/shift-market/dashboard", { workspace: agency });
    assert.deepEqual([limited.status, limited.json], [403, { error: "LIMITED_ACCESS" }]);
    assert.equal((await guest.call("GET", "/shift-market/dashboard", { workspace: guestShop })).status, 200);
  });

  it("opening a workspace may name the one being opened", async () => {
    assert.equal((await owner.call("POST", `/workspaces/${shopA}/open`, { workspace: shopA })).status, 200);
    assert.equal((await owner.call("GET", "/auth/me")).json.workspace.id, shopA);
  });

  it("after losing access the tab is refused until it asks without the old id; signing out still works", async () => {
    assert.equal((await owner.call("DELETE", `/workspace/members/${guestId}`, { workspace: agency })).status, 204);
    changed(await guest.call("GET", "/auth/me", { workspace: agency }));
    assert.equal((await guest.call("GET", "/auth/me")).json.workspace.id, guestShop);
    assert.equal((await guest.call("POST", "/auth/logout", { workspace: agency })).status, 204);
    const anonymous = await guest.call("GET", "/auth/me", { workspace: agency });
    assert.deepEqual([anonymous.status, anonymous.json.user], [200, undefined], "the header means nothing without a session");
  });
});
