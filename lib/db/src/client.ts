import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export type ConnectionErrorHandler = (error: Error) => void;

/** Code and message only: pg attaches the client, with its password, to the error object. */
const reportLost: ConnectionErrorHandler = (error) => {
  const { code } = error as { code?: string };
  console.error(`PostgreSQL connection lost${code ? ` (${code})` : ""}: ${error.message}`);
};

/**
 * A pool that survives PostgreSQL closing its connections (a restart, a failover). pg reports that as
 * an 'error' event, and without a listener Node ends the process. The pool drops the dead connection
 * itself and opens a new one for the next query, so reporting it is enough.
 */
export function createPool(connectionString: string, onConnectionError: ConnectionErrorHandler = reportLost) {
  const pool = new pg.Pool({ connectionString });
  pool.on("error", (error) => onConnectionError(error));
  // A connection taken for a transaction is not covered by the pool's listener. Its next query fails
  // and reports the loss, so there is nothing to do here but listen.
  pool.on("connect", (client) => { client.on("error", () => undefined); });
  return pool;
}

/** Creates a client without the import-time DATABASE_URL check of the package root. */
export function createDb(connectionString: string, onConnectionError?: ConnectionErrorHandler) {
  return drizzle(createPool(connectionString, onConnectionError), { schema });
}

export type Database = ReturnType<typeof createDb>;
