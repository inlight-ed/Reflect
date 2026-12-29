import { asc, eq } from "drizzle-orm";
import { database } from "./database";

/** The partners' orders report of a brand workspace: read from a file in the browser, stored here row by row. */
export type PartnerRow = { day: string; partner: string; orders: number };
export type PartnerReport = { fileName: string; rowsProcessed: number; uploadedAt: string; rows: PartnerRow[] };

export class PartnerReportError extends Error {}

const DAY = 86_400_000;
const INSERT_ROWS = 1000;
// PostgreSQL refuses a NUL character in text; line breaks and other control characters have no place in a name.
// eslint-disable-next-line no-control-regex
const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

/** A real calendar day from 2015 to a year ahead: a file may name a month by its last day. */
function isReportDay(day: string, now: number) {
  const time = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === day && day >= "2015-01-01" && time <= now + 366 * DAY;
}

/** Checked rows, one per day and partner: repeated ones are added up. */
export function normalizePartnerRows(rows: PartnerRow[], now = Date.now()): PartnerRow[] {
  const result = new Map<string, PartnerRow>();
  for (const row of rows) {
    const partner = clean(row.partner);
    if (!partner || !isReportDay(row.day, now)) throw new PartnerReportError("INVALID_REPORT");
    const key = `${row.day}|${partner}`;
    result.set(key, { day: row.day, partner, orders: (result.get(key)?.orders ?? 0) + row.orders });
  }
  return [...result.values()];
}

export async function getPartnerReport(workspaceId: string): Promise<PartnerReport | null> {
  const { db, partnerReportsTable, partnerReportRowsTable } = await database();
  // One snapshot, so a report replaced meanwhile never comes back with the other one's rows.
  return db.transaction(async (tx) => {
    const [head] = await tx.select().from(partnerReportsTable).where(eq(partnerReportsTable.workspaceId, workspaceId));
    if (!head) return null;
    const rows = await tx.select({ day: partnerReportRowsTable.day, partner: partnerReportRowsTable.partner, orders: partnerReportRowsTable.orders })
      .from(partnerReportRowsTable).where(eq(partnerReportRowsTable.workspaceId, workspaceId))
      .orderBy(asc(partnerReportRowsTable.day), asc(partnerReportRowsTable.partner));
    return { fileName: head.fileName, rowsProcessed: head.rowsProcessed, uploadedAt: head.uploadedAt.toISOString(), rows };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

/** The new report takes the place of the old one as a whole: either all of it is stored or nothing changes. */
export async function replacePartnerReport(workspaceId: string, input: { fileName: string; rowsProcessed: number; rows: PartnerRow[] }) {
  const rows = normalizePartnerRows(input.rows);
  const { db, partnerReportsTable, partnerReportRowsTable } = await database();
  const head = { fileName: clean(input.fileName) || "report", rowsProcessed: input.rowsProcessed, uploadedAt: new Date() };
  await db.transaction(async (tx) => {
    // The first statement locks the workspace's report, so two uploads at once follow one another.
    await tx.insert(partnerReportsTable).values({ workspaceId, ...head }).onConflictDoUpdate({ target: partnerReportsTable.workspaceId, set: head });
    await tx.delete(partnerReportRowsTable).where(eq(partnerReportRowsTable.workspaceId, workspaceId));
    for (let from = 0; from < rows.length; from += INSERT_ROWS) {
      await tx.insert(partnerReportRowsTable).values(rows.slice(from, from + INSERT_ROWS).map((row) => ({ ...row, workspaceId })));
    }
  });
  return (await getPartnerReport(workspaceId))!;
}

export async function clearPartnerReport(workspaceId: string) {
  const { db, partnerReportsTable } = await database();
  await db.delete(partnerReportsTable).where(eq(partnerReportsTable.workspaceId, workspaceId));
}
