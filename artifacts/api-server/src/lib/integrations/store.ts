import { and, eq, gte, inArray, min, ne } from "drizzle-orm";
import { database } from "../database";
import type { KnownOrder, StatusChange } from "./kaspi";
import { decryptSecret, encryptSecret, openSecret, secretHint } from "../security";

export type IntegrationKind = "KASPI_API" | "MOYSKLAD" | "REDSTAT_MCP" | "CUSTOM_MCP";
export type IntegrationState = "CONNECTED" | "ERROR" | "SYNCING" | "NOT_CONNECTED";

export type StoredIntegration = {
  kind: IntegrationKind;
  url: string | null;
  secret: string | null;
  status: IntegrationState;
  detail: string | null;
  meta: Record<string, unknown> | null;
  lastSyncAt: Date | null;
};

export async function getIntegration(workspaceId: string, kind: IntegrationKind): Promise<StoredIntegration | undefined> {
  const { db, integrationsTable } = await database();
  const [row] = await db.select().from(integrationsTable).where(and(eq(integrationsTable.workspaceId, workspaceId), eq(integrationsTable.kind, kind))).limit(1);
  if (!row) return undefined;
  const opened = row.secret ? openSecret(row.secret) : undefined;
  if (opened?.rotated) {
    // Encrypted with a previous key: re-encrypt with the current one.
    await db.update(integrationsTable).set({ secret: encryptSecret(opened.plain) }).where(and(eq(integrationsTable.workspaceId, workspaceId), eq(integrationsTable.kind, kind)));
  }
  return {
    kind,
    url: row.url,
    secret: opened?.plain ?? null,
    status: row.status as IntegrationState,
    detail: row.detail,
    meta: (row.meta as Record<string, unknown> | null) ?? null,
    lastSyncAt: row.lastSyncAt,
  };
}

export async function saveIntegration(workspaceId: string, kind: IntegrationKind, values: { url?: string | null; secret?: string | null; status: IntegrationState; detail?: string | null; meta?: Record<string, unknown> | null; lastSyncAt?: Date | null }) {
  const { db, integrationsTable } = await database();
  const row = {
    workspaceId,
    kind,
    url: values.url ?? null,
    secret: values.secret ? encryptSecret(values.secret) : null,
    status: values.status,
    detail: values.detail ?? null,
    meta: values.meta ?? null,
    lastSyncAt: values.lastSyncAt ?? null,
    updatedAt: new Date(),
  };
  await db.insert(integrationsTable).values(row).onConflictDoUpdate({ target: [integrationsTable.workspaceId, integrationsTable.kind], set: row });
}

export async function updateIntegrationStatus(workspaceId: string, kind: IntegrationKind, status: IntegrationState, detail: string | null, extra: { meta?: Record<string, unknown>; lastSyncAt?: Date } = {}) {
  const { db, integrationsTable } = await database();
  await db.update(integrationsTable).set({ status, detail, updatedAt: new Date(), ...(extra.meta ? { meta: extra.meta } : {}), ...(extra.lastSyncAt ? { lastSyncAt: extra.lastSyncAt } : {}) })
    .where(and(eq(integrationsTable.workspaceId, workspaceId), eq(integrationsTable.kind, kind)));
}

export async function deleteIntegration(workspaceId: string, kind: IntegrationKind) {
  const { db, integrationsTable } = await database();
  await db.delete(integrationsTable).where(and(eq(integrationsTable.workspaceId, workspaceId), eq(integrationsTable.kind, kind)));
}

/** Public view: never includes the secret, only a short hint. */
export async function listIntegrations(workspaceId: string) {
  const { db, integrationsTable } = await database();
  const rows = await db.select().from(integrationsTable).where(eq(integrationsTable.workspaceId, workspaceId));
  return rows.map((row) => {
    const secret = row.secret ? decryptSecret(row.secret) : undefined;
    return {
      kind: row.kind as IntegrationKind,
      url: row.url,
      secretHint: secret ? secretHint(secret) : row.secret ? "••••" : null,
      secretReadable: row.secret ? Boolean(secret) : true,
      status: row.status as IntegrationState,
      detail: row.detail,
      meta: (row.meta as Record<string, unknown> | null) ?? null,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
      updatedAt: row.updatedAt,
    };
  });
}

/** Orders created since `from`, by code: what a Kaspi sync compares its lists with. */
export async function storedOrders(workspaceId: string, from: Date): Promise<Map<string, KnownOrder>> {
  const { db, ordersTable } = await database();
  const rows = await db.selectDistinct({ orderCode: ordersTable.orderCode, status: ordersTable.status, source: ordersTable.source })
    .from(ordersTable).where(and(eq(ordersTable.workspaceId, workspaceId), gte(ordersTable.orderedAt, from)));
  const orders = new Map<string, KnownOrder>();
  for (const row of rows) {
    const order = orders.get(row.orderCode) ?? { statuses: new Set<string>(), fromApi: false };
    order.statuses.add(row.status);
    order.fromApi ||= row.source === "KASPI_API";
    orders.set(row.orderCode, order);
  }
  return orders;
}

/** When the oldest order created since `from` that is still on its way was created. */
export async function oldestOpenOrder(workspaceId: string, from: Date): Promise<Date | undefined> {
  const { db, ordersTable } = await database();
  const [row] = await db.select({ value: min(ordersTable.orderedAt) }).from(ordersTable)
    .where(and(eq(ordersTable.workspaceId, workspaceId), eq(ordersTable.status, "PENDING"), gte(ordersTable.orderedAt, from)));
  return row?.value ?? undefined;
}

/** Sets the new status on every stored line of the orders. Returns how many lines changed. */
export async function updateOrderStatuses(workspaceId: string, changes: StatusChange[]): Promise<number> {
  const { db, ordersTable } = await database();
  let updated = 0;
  await db.transaction(async (tx) => {
    for (const status of new Set(changes.map((change) => change.status))) {
      const codes = changes.filter((change) => change.status === status).map((change) => change.orderCode);
      for (let start = 0; start < codes.length; start += 500) {
        const result = await tx.update(ordersTable).set({ status })
          .where(and(eq(ordersTable.workspaceId, workspaceId), inArray(ordersTable.orderCode, codes.slice(start, start + 500)), ne(ordersTable.status, status)));
        updated += result.rowCount ?? 0;
      }
    }
  });
  return updated;
}
