import { toNodeHandler } from 'better-auth/node';
import express, { type NextFunction, type Request, type Response } from 'express';
import pg from 'pg';

import { auth } from './auth.ts';
import { config } from './config.ts';
import { HttpError } from './http/http-error.ts';
import { attachLiveUpdates } from './realtime/live-updates.ts';
import { startScheduler } from './jobs/scheduler.ts';
import { boardRouter } from './routes/board.ts';
import { faceRouter } from './routes/face.ts';
import { leaveRouter } from './routes/leave.ts';
import { membersRouter } from './routes/members.ts';
import { organisationsRouter } from './routes/organisations.ts';
import { profileRouter } from './routes/profile.ts';
import { punchesRouter } from './routes/punches.ts';
import { pushRouter } from './routes/push.ts';
import { reportsRouter } from './routes/reports.ts';
import { shiftsRouter } from './routes/shifts.ts';
import { sitesRouter } from './routes/sites.ts';

/** Postgres error code for a malformed value, such as an id in the URL that is not a UUID. */
const INVALID_TEXT_REPRESENTATION = '22P02';

const app = express();
// Do not advertise which web framework the server runs on.
app.disable('x-powered-by');

// Sign-up, sign-in, sign-out and session endpoints. Mounted before
// express.json() because Better Auth reads the request body itself.
app.all('/api/auth/*splat', toNodeHandler(auth));

// Used by hosting platforms and uptime checks to see that the server is alive.
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use(express.json());
app.use('/api', profileRouter);
app.use('/api', organisationsRouter);
app.use('/api', membersRouter);
app.use('/api', sitesRouter);
app.use('/api', punchesRouter);
app.use('/api', boardRouter);
app.use('/api', shiftsRouter);
app.use('/api', reportsRouter);
app.use('/api', leaveRouter);
app.use('/api', pushRouter);
app.use('/api', faceRouter);

// Every error thrown in a route ends up here. An HttpError carries a message
// written for the user; anything else is logged and hidden from the phone.
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message });
    return;
  }
  if (error instanceof pg.DatabaseError && error.code === INVALID_TEXT_REPRESENTATION) {
    res.status(400).json({ message: 'That id is not valid.' });
    return;
  }
  console.error(error);
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

const server = app.listen(config.port, () => {
  console.log(`Attendance API listening on port ${config.port}`);
});

// The admin board's live updates share the same port, over a WebSocket.
attachLiveUpdates(server);

// Hourly background jobs, such as the attendance roll-up.
startScheduler();
