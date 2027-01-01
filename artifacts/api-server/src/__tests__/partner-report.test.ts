/**
 * The partners' orders report belongs to a workspace. Runs against a live API like isolation.test.ts
 * (TEST_API_URL, skipped otherwise): isolation between workspaces, roles and size limits.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { normalizePartnerRows, PartnerReportError } from "../lib/partner-report";

const BASE = process.env["TEST_API_URL"];
const skip = BASE ? false : "set TEST_API_URL to run API partner report tests";
const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
/** Own address, so these sign-ups do not use up the limit of the other API tests. */
const ADDRESS = `10.78.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const PATH = "/shift-market/partner-report";

type Row = { day: string; partner: string; orders: number };
type Answer = { status: number; json: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

class Person {
  cookie = "";
  constructor(public workspace?: string) {}
  async call(method: string, path: string, body?: unknown, workspace = this.workspace): Promise<Answer> {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: { "content-type": "application/json", "x-forwarded-for": ADDRESS, ...(this.cookie ? { cookie: this.cookie } : {}), ...(workspace ? { "x-workspace-id": workspace } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = response.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0]!;
    const text = await response.text();
    return { status: response.status, json: text ? JSON.parse(text) : null };
  }
  async register(tag: string) {
    assert.equal((await this.call("POST", "/auth/register", { email: `partner-${tag}-${stamp}@example.kz`, password: "password-123" })).status, 201);
    return this;
  }
  async create(kind: string, name: string): Promise<string> {
    const created = await this.call("POST", "/workspaces", { kind, name: `${name} ${stamp}` });
    assert.equal(created.status, 201);
    return created.json.id;
  }
}

const row = (day: string, partner: string, orders: number): Row => ({ day, partner, orders });
const report = (rows: Row[], fileName = "partners.csv") => ({ fileName, rowsProcessed: rows.length, rows });

describe("partner rows", () => {
  it("adds up repeated rows, keeps a zero and trims the names", () => {
    assert.deepEqual(normalizePartnerRows([row("2026-07-01", " Magnum\u0000", 2), row("2026-07-01", "Magnum", 3), row("2026-07-02", "Magnum", 0)]), [row("2026-07-01", "Magnum", 5), row("2026-07-02", "Magnum", 0)]);
  });
  it("refuses a day that is not in the calendar or far from today, and a partner without a name", () => {
    for (const bad of [row("2026-02-31", "A", 1), row("2014-12-31", "A", 1), row("2099-01-01", "A", 1), row("2026-07-01", " ", 1)]) {
      assert.throws(() => normalizePartnerRows([bad]), PartnerReportError, JSON.stringify(bad));
    }
  });
});

describe("partner report API", { skip }, () => {
  const owner = new Person();
  let brandA = "";
  let brandB = "";
  let agency = "";
  const read = async (person: Person, workspace?: string) => (await person.call("GET", PATH, undefined, workspace)).json.report;
  const join = async (tag: string, workspace: string, invite: object) => {
    const person = await new Person().register(tag);
    const { token } = (await owner.call("POST", "/workspace/invites", invite, workspace)).json;
    assert.equal((await person.call("POST", `/invites/${token}/accept`)).status, 200);
    person.workspace = workspace;
    return person;
  };

  before(async () => {
    await owner.register("owner");
    brandA = await owner.create("BRAND", "Бренд А");
    brandB = await owner.create("BRAND", "Бренд Б");
    agency = await owner.create("AGENCY", "Агентство");
  });

  it("stores the report in the named workspace only, replaces it as a whole and clears it", async () => {
    assert.equal(await read(owner, brandA), null);
    assert.equal((await owner.call("PUT", PATH, report([row("2026-07-02", "Magnum", 5), row("2026-07-01", "Magnum", 0), row("2026-07-01", "Sulpak", 7)]), brandA)).status, 200);
    const stored = await read(owner, brandA);
    assert.equal(stored.fileName, "partners.csv");
    assert.equal(stored.rowsProcessed, 3);
    assert.deepEqual(stored.rows, [row("2026-07-01", "Magnum", 0), row("2026-07-01", "Sulpak", 7), row("2026-07-02", "Magnum", 5)]);
    assert.equal(await read(owner, brandB), null);

    assert.equal((await owner.call("PUT", PATH, report([row("2026-08-01", "Kaspi", 1)], "b.csv"), brandB)).status, 200);
    assert.equal((await owner.call("PUT", PATH, report([row("2026-08-01", "Magnum", 9)], "new.csv"), brandA)).status, 200);
    assert.deepEqual((await read(owner, brandA)).rows, [row("2026-08-01", "Magnum", 9)], "nothing of the first report is left");
    assert.equal((await owner.call("DELETE", PATH, undefined, brandA)).status, 204);
    assert.equal(await read(owner, brandA), null);
    assert.equal((await read(owner, brandB)).fileName, "b.csv", "the other workspace keeps its report");
  });

  it("a colleague reads and replaces it; a stranger, a guest, a viewer and a limited person do not", async () => {
    const member = await join("member", brandB, { role: "MEMBER" });
    assert.equal((await read(member)).fileName, "b.csv");
    assert.equal((await member.call("PUT", PATH, report([row("2026-08-02", "Kaspi", 2)], "member.csv"))).status, 200);
    assert.equal((await read(owner, brandB)).fileName, "member.csv");

    const body = report([row("2026-08-02", "X", 1)], "bad.csv");
    const viewer = await join("viewer", brandB, { role: "VIEWER" });
    for (const [method, payload] of [["GET", undefined], ["PUT", body], ["DELETE", undefined]] as const) {
      const answer = await viewer.call(method, PATH, payload);
      assert.deepEqual([answer.status, answer.json], [403, { error: "REPORT_ONLY" }], method);
      assert.equal((await new Person().call(method, PATH, payload)).status, 401, `guest ${method}`);
    }
    const client = (await owner.call("POST", "/clients", { name: `Клиент ${stamp}` }, agency)).json.id;
    const limited = await join("limited", agency, { role: "MEMBER", clientIds: [client] });
    assert.deepEqual((await limited.call("GET", PATH)).json, { error: "LIMITED_ACCESS" });
    assert.equal((await limited.call("PUT", PATH, body)).status, 403);
    const stranger = await new Person().register("stranger");
    assert.equal((await stranger.call("GET", PATH, undefined, brandB)).status, 409);
    assert.equal((await stranger.call("PUT", PATH, body, brandB)).status, 409);
    assert.deepEqual((await owner.call("PUT", PATH, body, agency)).json, { error: "NOT_BRAND" });
    assert.equal((await read(owner, brandB)).fileName, "member.csv");
  });

  it("gives a guest of the brand demo the example, and never to a signed-in person", async () => {
    const guest = await new Person().call("GET", `${PATH}?demo=BRAND`);
    assert.deepEqual([guest.status, guest.json.report.fileName], [200, "demo-sales-report.csv"]);
    assert.equal((await owner.call("GET", `${PATH}?demo=BRAND`, undefined, brandB)).json.report.fileName, "member.csv");
    const media = await new Person().call("GET", "/shift-market/external-media?demo=BRAND");
    assert.deepEqual([media.json.mode, media.json.effectSource], ["DEMO", "PARTNER_REPORT"]);
    assert.equal((await owner.call("GET", "/shift-market/external-media?demo=BRAND", undefined, brandB)).json.mode, "EMPTY");
  });

  it("refuses wrong or oversized reports and keeps the stored one", async () => {
    const many = (count: number, partner: string) => Array.from({ length: count }, (_, index) => row(new Date(Date.UTC(2025, 0, 1 + (index % 500))).toISOString().slice(0, 10), `${partner}${Math.floor(index / 500)}`, 1));
    for (const [name, body] of Object.entries({
      "no rows": report([]),
      "too many rows": report(many(10_001, "P")),
      "a negative count": report([row("2026-07-01", "A", -1)]),
      "a day that does not exist": report([row("2026-02-31", "A", 1)]),
      "a long name": report([row("2026-07-01", "A".repeat(121), 1)]),
    })) {
      const answer = await owner.call("PUT", PATH, body, brandB);
      assert.deepEqual([answer.status, answer.json], [400, { error: "INVALID_REPORT" }], name);
    }
    assert.equal((await owner.call("PUT", PATH, { ...report([row("2026-07-01", "A", 1)]), pad: "x".repeat(3_200_000) }, brandB)).status, 413);
    assert.equal((await read(owner, brandB)).fileName, "member.csv");
    assert.equal((await owner.call("PUT", PATH, report(many(10_000, "Дистрибьютор с длинным названием ")), brandB)).status, 200);
    assert.equal((await read(owner, brandB)).rows.length, 10_000);
  });
});
