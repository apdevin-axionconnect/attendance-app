import { Router } from 'express';

import { requireManager } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { readOptionalDate, readOptionalId, readPathParam, readRequiredChoice } from '../http/read-body.ts';
import { requireSession } from '../middleware/require-session.ts';
import { rollUpAroundPunch } from '../jobs/rollup.ts';
import { publishPunchChanged } from '../realtime/punch-events.ts';
import { OPEN_SESSION_CARRY_OVER, PUNCH_COLUMNS } from './punches.ts';

const REVIEW_DECISIONS = ['accepted', 'rejected'] as const;

type BoardState = 'in' | 'on_break' | 'out' | 'not_arrived';

/** What a person's most recent punch today says about where they are now. */
const STATE_AFTER_PUNCH: Record<string, BoardState> = {
  in: 'in',
  break_end: 'in',
  break_start: 'on_break',
  out: 'out',
};

export const boardRouter = Router();

/**
 * GET /api/board is the "who is in" board: every active member with the
 * state their latest punch today puts them in. Rejected punches are ignored.
 */
boardRouter.get('/board', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  // With ?site_id=..., only the people assigned to that site are listed.
  const siteId = readOptionalId(req.query.site_id, 'site_id');

  const rows = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query<{
      membership_id: string;
      full_name: string;
      last_punch_type: string | null;
      last_punch_at: string | null;
      is_today: boolean | null;
    }>(
      // The latest punch from today, or from last night if it is recent.
      // Without the second part, a night-shift worker who clocked in at
      // 22:00 would show as "not arrived" one minute after midnight.
      `SELECT m.id AS membership_id, p.full_name,
              latest.type AS last_punch_type, latest.punched_at AS last_punch_at, latest.is_today
         FROM memberships m
         JOIN profiles p ON p.id = m.user_id
         LEFT JOIN LATERAL (
              SELECT x.type, x.punched_at,
                     (x.punched_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date AS is_today
                FROM punches x
               WHERE x.membership_id = m.id
                 AND x.status <> 'rejected'
                 AND ((x.punched_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date
                      OR x.punched_at >= now() - $3::interval)
               ORDER BY x.punched_at DESC
               LIMIT 1
         ) latest ON true
        WHERE m.org_id = $1 AND m.status = 'active'
          AND ($4::uuid IS NULL OR EXISTS (
                SELECT 1 FROM site_assignments sa WHERE sa.site_id = $4 AND sa.membership_id = m.id))
        ORDER BY p.full_name`,
      [me.org_id, me.timezone, OPEN_SESSION_CARRY_OVER, siteId],
    );
    return result.rows;
  });

  const board = rows.map((row) => {
    // A clock-out from yesterday evening says nothing about today.
    const isFinishedYesterday = row.is_today === false && row.last_punch_type === 'out';
    const hasRelevantPunch = row.last_punch_type !== null && !isFinishedYesterday;
    return {
      membership_id: row.membership_id,
      full_name: row.full_name,
      state: hasRelevantPunch ? STATE_AFTER_PUNCH[row.last_punch_type as string] : 'not_arrived',
      since: hasRelevantPunch ? row.last_punch_at : null,
    };
  });
  res.json(board);
});

/** GET /api/punches/flagged lists punches waiting for an admin's decision, newest first. */
boardRouter.get('/punches/flagged', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const flagged = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query(
      // server_time is included so the reviewer can see how long an offline
      // punch took to arrive, next to the time the phone claims.
      `SELECT x.id, x.type, x.flag_reason, x.punched_at, x.server_time, x.distance_m, x.is_offline,
              x.face_score, x.selfie_path IS NOT NULL AS has_selfie,
              p.full_name, s.name AS site_name, s.radius_m
         FROM punches x
         JOIN memberships m ON m.id = x.membership_id
         JOIN profiles p ON p.id = m.user_id
         JOIN sites s ON s.id = x.site_id
        WHERE x.org_id = $1 AND x.status = 'flagged'
        ORDER BY x.punched_at DESC`,
      [me.org_id],
    );
    return result.rows;
  });

  res.json(flagged);
});

/**
 * PATCH /api/punches/:punchId/review approves or rejects a flagged punch.
 * Body: { status: 'accepted' | 'rejected' }
 */
boardRouter.patch('/punches/:punchId/review', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const punchId = readPathParam(req.params.punchId);
  const decision = readRequiredChoice(req.body, 'status', REVIEW_DECISIONS);

  const reviewed = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    // A review needs a second person. A manager cannot clear their own
    // flagged punch; an admin (the organisation's owner) can, because there
    // may be nobody above them, and the audit columns record that they did.
    const mayReviewOwnPunch = me.role === 'admin';

    // Only a punch that is still flagged can be decided, so two admins
    // tapping at the same moment cannot overwrite each other. reviewed_by
    // and reviewed_at keep a record of who decided and when.
    const result = await client.query<{ membership_id: string; work_date: string }>(
      `UPDATE punches
          SET status = $1, reviewed_by = $5, reviewed_at = now()
        WHERE id = $2 AND org_id = $3 AND status = 'flagged'
          AND ($6 OR membership_id <> $5)
        RETURNING membership_id, (punched_at AT TIME ZONE $4)::date::text AS work_date`,
      [decision, punchId, me.org_id, me.timezone, me.id, mayReviewOwnPunch],
    );
    if (result.rowCount === 0) {
      throw new HttpError(404, 'This punch was not found, was already reviewed, or is your own.');
    }
    return { orgId: me.org_id, ...result.rows[0] };
  });

  // The decision changes what that day adds up to, even if it was last week,
  // so the day is recalculated straight away rather than left wrong.
  await rollUpAroundPunch(reviewed.membership_id, reviewed.work_date);

  publishPunchChanged(reviewed.orgId);
  res.json({ message: `Punch ${decision}.` });
});

/**
 * GET /api/members/:membershipId/punches?date=YYYY-MM-DD is one member's
 * timeline for a day (today when no date is given).
 */
boardRouter.get('/members/:membershipId/punches', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const membershipId = readPathParam(req.params.membershipId);
  const date = readOptionalDate(req.query.date);

  const detail = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const member = await client.query<{ full_name: string }>(
      `SELECT p.full_name
         FROM memberships m JOIN profiles p ON p.id = m.user_id
        WHERE m.id = $1 AND m.org_id = $2`,
      [membershipId, me.org_id],
    );
    if (member.rowCount === 0) {
      throw new HttpError(404, 'Member not found.');
    }

    const punches = await client.query(
      `SELECT ${PUNCH_COLUMNS}
         FROM punches
        WHERE membership_id = $1
          AND (punched_at AT TIME ZONE $2)::date = COALESCE($3::date, (now() AT TIME ZONE $2)::date)
        ORDER BY punched_at`,
      [membershipId, me.timezone, date],
    );
    return { full_name: member.rows[0].full_name, punches: punches.rows };
  });

  res.json(detail);
});
