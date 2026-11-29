/**
 * Server start-up. Run with: npm run dev (or npm start).
 *
 * The routes live in app.ts. This file only switches things on: it opens
 * the port, attaches live updates and starts the hourly jobs.
 */
import { app } from './app.ts';
import { config } from './config.ts';
import { startScheduler } from './jobs/scheduler.ts';
import { attachLiveUpdates } from './realtime/live-updates.ts';

const server = app.listen(config.port, () => {
  console.log(`Attendance API listening on port ${config.port}`);
});

// The admin board's live updates share the same port, over a WebSocket.
attachLiveUpdates(server);

// Hourly background jobs, such as the attendance roll-up.
startScheduler();
