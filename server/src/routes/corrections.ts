import { Router } from 'express';
import pg from 'pg';

import { requireManager, requireMembership } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import {
  readPathParam,
  readRequiredChoice,
  readRequiredText,
  readRequiredTimestamp,
} from '../http/read-body.ts';
import { rollUpAroundPunch } from '../jobs/rollup.ts';
import { correctionRequestLimit } from '../middleware/rate-limit.ts';
import { requireSession } from '../middleware/require-session.ts';
import { publishPunchChanged } from '../realtime/punch-events.ts';

const PUNCH_TYPES = ['in', 'out', 'break_start', 'break_end'] as const;
const DECISIONS = ['approved', 'rejected'] as const;
const MAX_REASON_LENGTH = 300;
/** A correction can reach back this far. Older than that, the month is usually already paid. */
const MAX_AGE_DAYS = 30;
/** How many of their own requests a person is shown. */
const MY_REQUESTS_LIMIT = 50;

/** Error codes raised by decide_correction (db/migrations/008_punch_corrections.sql). */
const NOT_PENDING = 'AT010';
const NOT_ALLOWED = 'AT011';

const CORRECTION_COLUMNS = `c.id, c.type, c.punched_at, c.reason, c.status, c.created_at, s.name AS site_name`;

export const correctionsRouter = Router();

/**
 * POST /api/corrections asks for a missed punch to be added.
 * Body: { site_id, type, punched_at (ISO time), reason }
 *
 * Nothing is added to the person's attendance yet. That happens only if an
 * admin or manager approves the request.
 */
correctionsRouter.post('/corrections', requireSession, correctionRequestLimit, async (req, res) => {
  const userId: string = res.locals.userId;
  const siteId = readRequiredText(req.body, 'site_id', 36);
  const type = readRequiredChoice(req.body, 'type', PUNCH_TYPES);
  // Not in the future and not older than the limit; both are checked by the reader.
  const punchedAt = readRequiredTimestamp(req.body, 'punched_at', MAX_AGE_DAYS);
  const reason = readRequiredText(req.body, 'reason', MAX_REASON_LENGTH);
  if (Date.parse(punchedAt) > Date.now()) {
    throw new HttpError(400, 'The time cannot be in the future.');
  }

  await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);

    // The site must be one this person is assigned to, which also proves it
    // belongs to their organisation.
    const site = await client.query(
      `SELECT 1 FROM site_assignments sa JOIN sites s ON s.id = sa.site_id
        WHERE sa.membership_id = $1 AND sa.site_id::text = $2 AND s.org_id = $3`,
      [me.id, siteId, me.org_id],
    );
    if (site.rowCount === 0) {
      throw new HttpError(400, 'Choose one of the sites you are assigned to.');
    }

    await client.query(
      `INSERT INTO punch_corrections (org_id, membership_id, site_id, type, punched_at, reason)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [me.org_id, me.id, siteId, type, punchedAt, reason],
    );
  });

  res.status(201).json({ message: 'Your request was sent to your admin.' });
});

/** GET /api/corrections/mine lists the caller's own requests, newest first. */
correctionsRouter.get('/corrections/mine', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const requests = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    const result = await client.query(
      `SELECT ${CORRECTION_COLUMNS}
         FROM punch_corrections c JOIN sites s ON s.id = c.site_id
        WHERE c.membership_id = $1
        ORDER BY c.created_at DESC
        LIMIT $2`,
      [me.id, MY_REQUESTS_LIMIT],
    );
    return result.rows;
  });

  res.json(requests);
});

/** GET /api/corrections/pending lists the organisation's undecided requests, oldest first. */
correctionsRouter.get('/corrections/pending', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const requests = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query(
      `SELECT ${CORRECTION_COLUMNS}, p.full_name
         FROM punch_corrections c
         JOIN sites s ON s.id = c.site_id
         JOIN memberships m ON m.id = c.membership_id
         JOIN profiles p ON p.id = m.user_id
        WHERE c.org_id = $1 AND c.status = 'pending'
        ORDER BY c.created_at`,
      [me.org_id],
    );
    return result.rows;
  });

  res.json(requests);
});

/**
 * PATCH /api/corrections/:correctionId decides a request.
 * Body: { status: 'approved' | 'rejected' }
 *
 * The rules (who may decide, and that a request is decided only once) live
 * in the database function decide_correction, so they hold however it is called.
 */
correctionsRouter.patch('/corrections/:correctionId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const correctionId = readPathParam(req.params.correctionId);
  const decision = readRequiredChoice(req.body, 'status', DECISIONS);

  const decided = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);

    // A request from another organisation is "not found", so its existence is not given away.
    const own = await client.query('SELECT 1 FROM punch_corrections WHERE id::text = $1 AND org_id = $2', [
      correctionId,
      me.org_id,
    ]);
    if (own.rowCount === 0) {
      throw new HttpError(404, 'This request was not found or was already decided.');
    }

    try {
      const result = await client.query<{ membership_id: string; work_date: string }>(
        `SELECT d.membership_id, (d.punched_at AT TIME ZONE $3)::date::text AS work_date
           FROM decide_correction($1, $2) d`,
        [correctionId, decision === 'approved', me.timezone],
      );
      return { orgId: me.org_id, ...result.rows[0] };
    } catch (error) {
      if (error instanceof pg.DatabaseError && error.code === NOT_PENDING) {
        throw new HttpError(404, 'This request was not found or was already decided.');
      }
      if (error instanceof pg.DatabaseError && error.code === NOT_ALLOWED) {
        throw new HttpError(403, 'You cannot decide your own request. Ask an admin.');
      }
      throw error;
    }
  });

  if (decision === 'approved') {
    // The new punch changes what that day adds up to, so it is recalculated now.
    await rollUpAroundPunch(decided.membership_id, decided.work_date);
    publishPunchChanged(decided.orgId);
  }
  res.json({ message: `Request ${decision}.` });
});
