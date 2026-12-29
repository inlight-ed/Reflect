import { date, doublePrecision, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { workspacesTable } from "./accounts";

/** The partners' orders report a brand uploaded: one per workspace, a new file replaces it as a whole. */
export const partnerReportsTable = pgTable("partner_reports", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspacesTable.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  /** Lines read from the file, before they were added up by day and partner. */
  rowsProcessed: integer("rows_processed").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Orders by day and partner. A missing row means the file says nothing about that partner on that day;
 * zero is stored only where the file says zero.
 */
export const partnerReportRowsTable = pgTable("partner_report_rows", {
  workspaceId: text("workspace_id").notNull().references(() => partnerReportsTable.workspaceId, { onDelete: "cascade" }),
  day: date("day", { mode: "string" }).notNull(),
  partner: text("partner").notNull(),
  orders: doublePrecision("orders").notNull(),
}, (table) => [primaryKey({ columns: [table.workspaceId, table.day, table.partner] })]);
