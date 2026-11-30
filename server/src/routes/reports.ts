import { Router } from 'express';

import { requireManager, requireMembership } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { reportRefreshLimit } from '../middleware/rate-limit.ts';
import { requireSession } from '../middleware/require-session.ts';
import { rollUpOrganisationDay } from '../jobs/rollup.ts';

const MONTH_FORMAT_LENGTH = 'YYYY-MM'.length;

export const reportsRouter = Router();

/**
 * GET /api/reports/monthly?month=YYYY-MM is the monthly report: one line
 * per member with their day counts and hours.
 *
 * It reads only attendance_days, the table the roll-up job prepares, and
 * never the raw punches. That keeps the report fast however many punches
 * exist, and guarantees every screen shows the same figures.
 */
reportsRouter.get('/reports/monthly', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const firstDay = firstDayOfMonth(req.query.month);

  const rows = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query(
      `SELECT m.id AS membership_id, p.full_name,
              count(*) FILTER (WHERE d.status = 'present')::int  AS present_days,
              count(*) FILTER (WHERE d.status = 'late')::int     AS late_days,
              count(*) FILTER (WHERE d.status = 'half_day')::int AS half_days,
              count(*) FILTER (WHERE d.status = 'absent')::int   AS absent_days,
              count(*) FILTER (WHERE d.status = 'leave')::int    AS leave_days,
              COALESCE(sum(d.worked_minutes), 0)::int   AS worked_minutes,
              COALESCE(sum(d.overtime_minutes), 0)::int AS overtime_minutes
         FROM memberships m
         JOIN profiles p ON p.id = m.user_id
         LEFT JOIN attendance_days d
                ON d.membership_id = m.id
               AND d.work_date >= $2::date
               AND d.work_date <  $2::date + interval '1 month'
        WHERE m.org_id = $1 AND m.status = 'active'
        GROUP BY m.id, p.full_name
        ORDER BY p.full_name`,
      [me.org_id, firstDay],
    );
    return result.rows;
  });

  res.json(rows);
});

/**
 * GET /api/attendance/week is the caller's own hours for the current week,
 * Monday to Sunday in their organisation's timezone: always seven lines,
 * with 0 minutes for days that have no summary yet.
 *
 * Like the report, it reads attendance_days. Today has no line there until
 * the roll-up job has run, so the phone fills in today from its own punches.
 */
reportsRouter.get('/attendance/week', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const days = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    const result = await client.query(
      `WITH this_week AS (
         SELECT date_trunc('week', now() AT TIME ZONE $2)::date AS monday
       )
       SELECT to_char(day.work_date, 'YYYY-MM-DD') AS work_date,
              COALESCE(d.worked_minutes, 0)::int AS worked_minutes
         FROM this_week
        -- Whole numbers added to a date stay a date, so no timezone or clock change can shift a day.
        CROSS JOIN LATERAL (SELECT this_week.monday + step AS work_date FROM generate_series(0, 6) AS step) AS day
         LEFT JOIN attendance_days d
                ON d.membership_id = $1 AND d.work_date = day.work_date
        ORDER BY day.work_date`,
      [me.id, me.timezone],
    );
    return result.rows;
  });

  res.json(days);
});

/**
 * GET /api/attendance/month?month=YYYY-MM is the caller's own daily
 * summaries for one month, oldest first: what kind of day each was and how
 * long they worked. Days with no summary (not yet rolled up, or before they
 * joined) are simply not in the list.
 */
reportsRouter.get('/attendance/month', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const firstDay = firstDayOfMonth(req.query.month);

  const days = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    const result = await client.query(
      `SELECT to_char(work_date, 'YYYY-MM-DD') AS work_date, status, worked_minutes
         FROM attendance_days
        WHERE membership_id = $1
          AND work_date >= $2::date
          AND work_date <  $2::date + interval '1 month'
        ORDER BY work_date`,
      [me.id, firstDay],
    );
    return result.rows;
  });

  res.json(days);
});

/**
 * POST /api/reports/refresh?month=YYYY-MM recalculates a month now, for an
 * admin who does not want to wait for the hourly job. Days in the future
 * are skipped.
 */
reportsRouter.post('/reports/refresh', requireSession, reportRefreshLimit, async (req, res) => {
  const userId: string = res.locals.userId;
  const firstDay = firstDayOfMonth(req.query.month);

  const { orgId, dates } = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query<{ work_date: string }>(
      `SELECT day::date::text AS work_date
         FROM generate_series($1::date, $1::date + interval '1 month' - interval '1 day', interval '1 day') AS day
        WHERE day::date <= (now() AT TIME ZONE $2)::date`,
      [firstDay, me.timezone],
    );
    return { orgId: me.org_id, dates: result.rows.map((row) => row.work_date) };
  });

  for (const date of dates) {
    await rollUpOrganisationDay(orgId, date);
  }
  res.json({ message: `Recalculated ${dates.length} days.` });
});

/** "2026-11" -> "2026-11-01". Rejects anything that is not a real month. */
function firstDayOfMonth(month: unknown): string {
  const firstDay = `${month}-01`;
  const isValid =
    typeof month === 'string' &&
    month.length === MONTH_FORMAT_LENGTH &&
    month[4] === '-' &&
    !Number.isNaN(Date.parse(firstDay));
  if (!isValid) {
    throw new HttpError(400, '"month" is required, written as YYYY-MM.');
  }
  return firstDay;
}
