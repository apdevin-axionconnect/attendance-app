import { Router } from 'express';

import { requireManager, requireMembership } from '../db/memberships.ts';
import { pool, withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import {
  readOptionalText,
  readPathParam,
  readRequiredChoice,
  readRequiredDateField,
} from '../http/read-body.ts';
import { leaveRequestLimit } from '../middleware/rate-limit.ts';
import { requireSession } from '../middleware/require-session.ts';
import { rollUpMemberDays } from '../jobs/rollup.ts';
import { sendPush } from '../notifications/send-push.ts';

const LEAVE_DECISIONS = ['approved', 'rejected'] as const;
const MAX_REASON_LENGTH = 300;
/** Keeps one request to a sensible length, and the recalculation after approval small. */
const MAX_LEAVE_DAYS = 60;

const LEAVE_COLUMNS = `l.id, l.start_date::text AS start_date, l.end_date::text AS end_date,
  l.reason, l.status, l.created_at, l.decided_at`;

export const leaveRouter = Router();

/**
 * POST /api/leave asks for time off.
 * Body: { start_date: "YYYY-MM-DD", end_date: "YYYY-MM-DD", reason?: string }
 */
leaveRouter.post('/leave', requireSession, leaveRequestLimit, async (req, res) => {
  const userId: string = res.locals.userId;
  const startDate = readRequiredDateField(req.body, 'start_date');
  const endDate = readRequiredDateField(req.body, 'end_date');
  const reason = readOptionalText(req.body, 'reason', MAX_REASON_LENGTH);

  const requestedDays = daysBetween(startDate, endDate) + 1;
  if (requestedDays < 1) {
    throw new HttpError(400, 'The last day cannot be before the first day.');
  }
  if (requestedDays > MAX_LEAVE_DAYS) {
    throw new HttpError(400, `One request can cover at most ${MAX_LEAVE_DAYS} days.`);
  }

  const { orgId, requesterName } = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);

    // "Today" is the organisation's. One day of slack covers a phone in a timezone behind it.
    const timing = await client.query<{ is_past: boolean }>(
      `SELECT $1::date < (now() AT TIME ZONE $2)::date - 1 AS is_past`,
      [startDate, me.timezone],
    );
    if (timing.rows[0].is_past) {
      throw new HttpError(400, 'Leave cannot start in the past.');
    }

    await client.query(
      `INSERT INTO leave_requests (org_id, membership_id, start_date, end_date, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [me.org_id, me.id, startDate, endDate, reason],
    );

    const profile = await client.query<{ full_name: string }>('SELECT full_name FROM profiles WHERE id = $1', [userId]);
    return { orgId: me.org_id, requesterName: profile.rows[0].full_name };
  });

  // Tell the people who can decide. Not awaited: the request is already saved.
  void sendPush(await findManagerUserIds(orgId), {
    title: 'New leave request',
    body: `${requesterName} asked for leave from ${startDate} to ${endDate}.`,
    screen: '/leave-approvals',
  });

  res.status(201).json({ message: 'Leave requested.' });
});

/** GET /api/leave/mine lists the caller's own requests, newest first. */
leaveRouter.get('/leave/mine', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const requests = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    const result = await client.query(
      `SELECT ${LEAVE_COLUMNS} FROM leave_requests l
        WHERE l.membership_id = $1 ORDER BY l.created_at DESC`,
      [me.id],
    );
    return result.rows;
  });

  res.json(requests);
});

/** GET /api/leave/pending lists requests waiting for a decision. Admins and managers only. */
leaveRouter.get('/leave/pending', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const requests = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query(
      `SELECT ${LEAVE_COLUMNS}, p.full_name
         FROM leave_requests l
         JOIN memberships m ON m.id = l.membership_id
         JOIN profiles p ON p.id = m.user_id
        WHERE l.org_id = $1 AND l.status = 'pending'
        ORDER BY l.start_date`,
      [me.org_id],
    );
    return result.rows;
  });

  res.json(requests);
});

/**
 * PATCH /api/leave/:leaveId approves or rejects a pending request.
 * Body: { status: 'approved' | 'rejected' }
 */
leaveRouter.patch('/leave/:leaveId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const leaveId = readPathParam(req.params.leaveId);
  const decision = readRequiredChoice(req.body, 'status', LEAVE_DECISIONS);

  const decided = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    // Leave needs a second person's decision. A manager cannot approve their
    // own request; an admin (the organisation's owner) can, because there may
    // be nobody above them, and decided_by records that they did.
    const mayDecideOwnRequest = me.role === 'admin';

    // Only a request that is still pending can be decided.
    const result = await client.query<{
      membership_id: string;
      start_date: string;
      end_date: string;
      staff_user_id: string;
    }>(
      `UPDATE leave_requests l
          SET status = $1, decided_by = $2, decided_at = now()
        WHERE l.id = $3 AND l.org_id = $4 AND l.status = 'pending'
          AND ($5 OR l.membership_id <> $2)
        RETURNING l.membership_id, l.start_date::text AS start_date, l.end_date::text AS end_date,
                  (SELECT m.user_id FROM memberships m WHERE m.id = l.membership_id) AS staff_user_id`,
      [decision, me.id, leaveId, me.org_id, mayDecideOwnRequest],
    );
    if (result.rowCount === 0) {
      throw new HttpError(404, 'This request was not found, was already decided, or is your own.');
    }
    return { ...result.rows[0], timezone: me.timezone };
  });

  // Approved leave turns "absent" days into "leave" days, so any of those
  // days that were already summarised are recalculated now.
  if (decision === 'approved') {
    await rollUpMemberDays(decided.membership_id, decided.start_date, decided.end_date, decided.timezone);
  }

  void sendPush([decided.staff_user_id], {
    title: decision === 'approved' ? 'Leave approved' : 'Leave not approved',
    body: `Your leave from ${decided.start_date} to ${decided.end_date} was ${decision}.`,
    screen: '/leave',
  });

  res.json({ message: `Leave ${decision}.` });
});

/** Whole days from the first date to the second. Negative if the second is earlier. */
function daysBetween(firstDate: string, secondDate: string): number {
  const millisecondsPerDay = 24 * 60 * 60 * 1000;
  return Math.round((Date.parse(secondDate) - Date.parse(firstDate)) / millisecondsPerDay);
}

/**
 * The user ids of everyone who can decide leave in an organisation.
 * Looked up with the server's own role, because a staff member is not
 * allowed to list their organisation's admins.
 */
async function findManagerUserIds(orgId: string): Promise<string[]> {
  const result = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM memberships
      WHERE org_id = $1 AND status = 'active' AND role IN ('admin', 'manager')`,
    [orgId],
  );
  return result.rows.map((row) => row.user_id);
}
