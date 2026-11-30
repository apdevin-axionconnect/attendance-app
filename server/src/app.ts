import { fileURLToPath } from 'node:url';

import { toNodeHandler } from 'better-auth/node';
import express, { type NextFunction, type Request, type Response } from 'express';
import pg from 'pg';

import { auth } from './auth.ts';
import { HttpError } from './http/http-error.ts';
import { boardRouter } from './routes/board.ts';
import { contractorsRouter } from './routes/contractors.ts';
import { correctionsRouter } from './routes/corrections.ts';
import { exportRouter } from './routes/export.ts';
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

/** Postgres error codes starting "22" all mean a value was malformed or out of range. */
const DATA_EXCEPTION_CLASS = '22';

/** The status of an error that is the client's fault (400 to 499), or null for anything else. */
function readClientErrorStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const status = (error as { status?: unknown }).status;
  const isClientError = typeof status === 'number' && status >= 400 && status < 500;
  return isClientError ? status : null;
}

/**
 * The Express application: every route and the error handler, but nothing
 * that runs by itself. Starting the server (index.ts) and the tests both
 * import it from here, so tests exercise exactly the routes that ship.
 */
export const app = express();

// Do not advertise which web framework the server runs on.
app.disable('x-powered-by');

// Sign-up, sign-in, sign-out and session endpoints. Mounted before
// express.json() because Better Auth reads the request body itself.
app.all('/api/auth/*splat', toNodeHandler(auth));

/**
 * The read-only admin page (server/web). It is served from the API's own
 * address, so the browser sends the same session cookie the API checks and
 * no cross-site access has to be opened up.
 *
 * The headers tell the browser to run only the page's own script file (no
 * inline script, nothing from other sites), never to show the page inside
 * another site's frame, and not to keep a copy.
 */
const ADMIN_PAGE_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
    "form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};
app.use(
  '/admin',
  express.static(fileURLToPath(new URL('../web/', import.meta.url)), {
    setHeaders: (res) => res.set(ADMIN_PAGE_HEADERS),
  }),
);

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
app.use('/api', contractorsRouter);
app.use('/api', correctionsRouter);
app.use('/api', exportRouter);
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
  if (error instanceof pg.DatabaseError && error.code?.startsWith(DATA_EXCEPTION_CLASS)) {
    // Postgres could not make sense of a value, such as a date that does not exist.
    res.status(400).json({ message: 'One of the values sent is not valid.' });
    return;
  }

  // Express reports a malformed or oversized request body with its own
  // status (400 or 413). Those are the sender's mistake, not a server fault.
  const requestProblemStatus = readClientErrorStatus(error);
  if (requestProblemStatus !== null) {
    res.status(requestProblemStatus).json({ message: 'The request could not be read. Check what was sent.' });
    return;
  }

  console.error(error);
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
});
