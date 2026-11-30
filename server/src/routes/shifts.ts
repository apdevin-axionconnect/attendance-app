import { Router } from 'express';
import type { PoolClient } from 'pg';
import pg from 'pg';

import { requireManager, requireMembership } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { readPathParam, readRequiredNumber, readRequiredText, readRequiredTime } from '../http/read-body.ts';
import { requireSession } from '../middleware/require-session.ts';

const MAX_SHIFT_NAME_LENGTH = 60;
/** Same limits as the check constraint on shifts.grace_minutes in db/schema.sql. */
const MAX_GRACE_MINUTES = 120;
/** Postgres error code for breaking a unique constraint, here unique (org_id, name). */
const UNIQUE_VIOLATION = '23505';

export const shiftsRouter = Router();

/**
 * GET /api/my-shift is the shift the caller is on today, or null if they
 * have not been put on one. "Today" is the organisation's own date.
 */
shiftsRouter.get('/my-shift', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const shift = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    const result = await client.query(
      `SELECT s.name,
              to_char(s.start_time, 'HH24:MI') AS start_time,
              to_char(s.end_time, 'HH24:MI')   AS end_time
         FROM shift_assignments a
         JOIN shifts s ON s.id = a.shift_id
        WHERE a.membership_id = $1
          AND a.effective_from <= (now() AT TIME ZONE $2)::date
          AND (a.effective_to IS NULL OR a.effective_to >= (now() AT TIME ZONE $2)::date)
        ORDER BY a.effective_from DESC
        LIMIT 1`,
      [me.id, me.timezone],
    );
    return result.rows[0] ?? null;
  });

  res.json(shift);
});

/** GET /api/shifts lists the organisation's shifts with how many people are on each. */
shiftsRouter.get('/shifts', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const shifts = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query(
      `SELECT s.id, s.name, to_char(s.start_time, 'HH24:MI') AS start_time,
              to_char(s.end_time, 'HH24:MI') AS end_time, s.grace_minutes,
              (SELECT count(*)::int FROM shift_assignments a
                WHERE a.shift_id = s.id AND a.effective_to IS NULL) AS assigned_count
         FROM shifts s
        WHERE s.org_id = $1
        ORDER BY s.start_time, s.name`,
      [me.org_id],
    );
    return result.rows;
  });

  res.json(shifts);
});

/**
 * POST /api/shifts creates a shift.
 * Body: { name, start_time: "HH:MM", end_time: "HH:MM", grace_minutes }
 * An end time earlier than the start time means the shift runs overnight.
 */
shiftsRouter.post('/shifts', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const name = readRequiredText(req.body, 'name', MAX_SHIFT_NAME_LENGTH);
  const startTime = readRequiredTime(req.body, 'start_time');
  const endTime = readRequiredTime(req.body, 'end_time');
  const graceMinutes = Math.round(readRequiredNumber(req.body, 'grace_minutes', 0, MAX_GRACE_MINUTES));

  if (startTime === endTime) {
    throw new HttpError(400, 'The start and end time cannot be the same.');
  }

  try {
    await withUserContext(userId, async (client) => {
      const me = await requireManager(client, userId);
      await client.query(
        `INSERT INTO shifts (org_id, name, start_time, end_time, grace_minutes)
         VALUES ($1, $2, $3, $4, $5)`,
        [me.org_id, name, startTime, endTime, graceMinutes],
      );
    });
  } catch (error) {
    if (error instanceof pg.DatabaseError && error.code === UNIQUE_VIOLATION) {
      throw new HttpError(409, 'A shift with this name already exists.');
    }
    throw error;
  }

  res.status(201).json({ message: 'Shift created.' });
});

/** GET /api/shifts/:shiftId returns one shift and every active member, marked as on it or not. */
shiftsRouter.get('/shifts/:shiftId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const shiftId = readPathParam(req.params.shiftId);

  const detail = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const shift = await findShiftInOrganisation(client, shiftId, me.org_id);

    const members = await client.query(
      `SELECT m.id AS membership_id, p.full_name, m.role,
              EXISTS (SELECT 1 FROM shift_assignments a
                       WHERE a.membership_id = m.id AND a.shift_id = $1
                         AND a.effective_to IS NULL) AS is_assigned
         FROM memberships m
         JOIN profiles p ON p.id = m.user_id
        WHERE m.org_id = $2 AND m.status = 'active'
        ORDER BY p.full_name`,
      [shiftId, me.org_id],
    );
    return { ...shift, members: members.rows };
  });

  res.json(detail);
});

/**
 * PUT /api/shifts/:shiftId/members/:membershipId puts a member on a shift
 * from today. A member is on one shift at a time, so their previous shift
 * ends yesterday. The history is kept, so old days are still judged by the
 * shift the member had at the time.
 */
shiftsRouter.put('/shifts/:shiftId/members/:membershipId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const shiftId = readPathParam(req.params.shiftId);
  const membershipId = readPathParam(req.params.membershipId);

  await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    await findShiftInOrganisation(client, shiftId, me.org_id);
    await requireMemberInOrganisation(client, membershipId, me.org_id);
    await endCurrentShift(client, membershipId, me.timezone);

    await client.query(
      `INSERT INTO shift_assignments (membership_id, shift_id, effective_from)
       VALUES ($1, $2, (now() AT TIME ZONE $3)::date)`,
      [membershipId, shiftId, me.timezone],
    );
  });

  res.json({ message: 'Member put on shift.' });
});

/** The most people one request may move. An organisation larger than this assigns in several goes. */
const MAX_BULK_MEMBERS = 500;

/**
 * PUT /api/shifts/:shiftId/members puts several members on a shift at once,
 * from today. Body: { membership_ids: string[] }
 *
 * It is all or nothing: if any id is not a member of this organisation,
 * nobody is moved. People already on the shift are left as they are.
 */
shiftsRouter.put('/shifts/:shiftId/members', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const shiftId = readPathParam(req.params.shiftId);
  const membershipIds: unknown = req.body?.membership_ids;
  const isListOfIds =
    Array.isArray(membershipIds) && membershipIds.length > 0 && membershipIds.every((id) => typeof id === 'string');
  if (!isListOfIds) {
    throw new HttpError(400, '"membership_ids" must be a list with at least one member id.');
  }
  if (membershipIds.length > MAX_BULK_MEMBERS) {
    throw new HttpError(400, `At most ${MAX_BULK_MEMBERS} people can be moved in one go.`);
  }

  const movedCount = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    await findShiftInOrganisation(client, shiftId, me.org_id);

    let moved = 0;
    for (const membershipId of new Set(membershipIds as string[])) {
      await requireMemberInOrganisation(client, membershipId, me.org_id);
      const already = await client.query(
        `SELECT 1 FROM shift_assignments
          WHERE membership_id = $1 AND shift_id = $2 AND effective_to IS NULL`,
        [membershipId, shiftId],
      );
      if (already.rowCount === 0) {
        await endCurrentShift(client, membershipId, me.timezone);
        await client.query(
          `INSERT INTO shift_assignments (membership_id, shift_id, effective_from)
           VALUES ($1, $2, (now() AT TIME ZONE $3)::date)`,
          [membershipId, shiftId, me.timezone],
        );
        moved += 1;
      }
    }
    return moved;
  });

  res.json({ message: `${movedCount} ${movedCount === 1 ? 'person' : 'people'} put on shift.`, moved: movedCount });
});

/** DELETE /api/shifts/:shiftId/members/:membershipId takes a member off their shift. */
shiftsRouter.delete('/shifts/:shiftId/members/:membershipId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const shiftId = readPathParam(req.params.shiftId);
  const membershipId = readPathParam(req.params.membershipId);

  await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    await findShiftInOrganisation(client, shiftId, me.org_id);
    await requireMemberInOrganisation(client, membershipId, me.org_id);
    await endCurrentShift(client, membershipId, me.timezone);
  });

  res.json({ message: 'Member taken off shift.' });
});

/**
 * Ends whatever shift the member is on now. An assignment that only started
 * today is deleted instead, because it never covered a full day.
 */
async function endCurrentShift(client: PoolClient, membershipId: string, timezone: string): Promise<void> {
  await client.query(
    `DELETE FROM shift_assignments
      WHERE membership_id = $1 AND effective_to IS NULL
        AND effective_from >= (now() AT TIME ZONE $2)::date`,
    [membershipId, timezone],
  );
  await client.query(
    `UPDATE shift_assignments
        SET effective_to = (now() AT TIME ZONE $2)::date - 1
      WHERE membership_id = $1 AND effective_to IS NULL`,
    [membershipId, timezone],
  );
}

async function findShiftInOrganisation(client: PoolClient, shiftId: string, orgId: string) {
  const result = await client.query(
    `SELECT id, name, to_char(start_time, 'HH24:MI') AS start_time,
            to_char(end_time, 'HH24:MI') AS end_time, grace_minutes
       FROM shifts WHERE id = $1 AND org_id = $2`,
    [shiftId, orgId],
  );
  if (result.rowCount === 0) {
    throw new HttpError(404, 'Shift not found.');
  }
  return result.rows[0];
}

async function requireMemberInOrganisation(client: PoolClient, membershipId: string, orgId: string) {
  const result = await client.query('SELECT 1 FROM memberships WHERE id = $1 AND org_id = $2', [
    membershipId,
    orgId,
  ]);
  if (result.rowCount === 0) {
    throw new HttpError(404, 'Member not found.');
  }
}
