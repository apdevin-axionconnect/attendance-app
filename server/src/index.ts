/**
 * Server start-up. Run with: npm run dev (or npm start).
 *
 * The routes live in app.ts. This file only switches things on: it opens
 * the port, attaches live updates and starts the hourly jobs. It also
 * switches them off again cleanly when the host asks the server to stop.
 */
import { app } from './app.ts';
import { config } from './config.ts';
import { pool } from './db/pool.ts';
import { startScheduler } from './jobs/scheduler.ts';
import { attachLiveUpdates } from './realtime/live-updates.ts';

/** How long requests in progress are given to finish before the server stops anyway. */
const SHUTDOWN_GRACE_MS = 10_000;

const server = app.listen(config.port, () => {
  console.log(`Attendance API listening on port ${config.port}`);
});

// The admin board's live updates share the same port, over a WebSocket.
const closeLiveUpdates = attachLiveUpdates(server);

// Hourly background jobs, such as the attendance roll-up.
startScheduler();

/**
 * Stops the server in order. Hosts send SIGTERM on every redeploy (and
 * Ctrl+C sends SIGINT): the server stops taking new requests, lets the ones
 * in progress finish, closes its database connections, and exits.
 */
let isShuttingDown = false;
function shutDown(signal: string) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`${signal} received: finishing requests in progress, then stopping.`);

  // If something refuses to close, stop anyway rather than hang the redeploy.
  setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS).unref();

  server.close(() => {
    pool
      .end()
      .catch((error) => console.error('Closing the database connections failed:', error))
      .finally(() => process.exit(0));
  });
  // Live-update connections stay open for hours and would hold the server up. Phones reconnect by themselves.
  closeLiveUpdates();
  // Connections with no request in progress are closed now; a request that is
  // still being answered (a punch, a selfie upload) is left to finish.
  server.closeIdleConnections();
}

process.on('SIGTERM', () => shutDown('SIGTERM'));
process.on('SIGINT', () => shutDown('SIGINT'));
