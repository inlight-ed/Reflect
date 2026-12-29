import app from "./app";
import { logger } from "./lib/logger";
import { hasPersistentKey } from "./lib/security";
import { scheduleMaintenance } from "./lib/maintenance";
import { releaseOwnSyncs, scheduleAutoSync, scheduleSyncRecovery } from "./lib/integrations/service";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

// Integration tokens are encrypted at rest. Without a persistent key they would become
// unreadable after every restart, so production refuses to start instead of degrading silently.
if (process.env["NODE_ENV"] === "production" && process.env["DATABASE_URL"] && !hasPersistentKey()) {
  logger.fatal("ENCRYPTION_KEY (or SESSION_SECRET) must be set in production. Add it as a secret and restart.");
  process.exit(1);
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

// docker stop / redeploy sends SIGTERM: stop taking requests and let running ones finish.
// Syncs still running are handed over, and the next instance resumes them on startup.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, async () => {
    logger.info({ signal }, "Shutting down");
    await releaseOwnSyncs().catch(() => undefined);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}

// Daily housekeeping: expired sessions, old sync log, stale counters.
scheduleMaintenance();
// Syncs cut off by a restart start again by themselves.
if (process.env["DATABASE_URL"]) scheduleSyncRecovery();
// Connected shops are read again every few hours (SYNC_EVERY_HOURS).
if (process.env["DATABASE_URL"]) scheduleAutoSync();
