import { pool } from '../db/pool.ts';

/**
 * The attendance roll-up turns raw punches into one attendance_days row per
 * member per day. The work itself is the SQL function rollup_attendance
 * (db/migrations/004_attendance_rollup.sql); these helpers only call it.
 *
 * They use the server's own database role, not a user's, because
 * attendance_days is written by the system and never directly by a person.
 */

/** Hourly job: yesterday for every organisation, plus any missed days in the past week. */
export async function rollUpRecentDays(): Promise<void> {
  await pool.query('SELECT rollup_recent_days()');
}

/** Recalculates one date for a whole organisation. */
export async function rollUpOrganisationDay(orgId: string, date: string): Promise<void> {
  await pool.query('SELECT rollup_attendance($1::date, $2)', [date, orgId]);
}

/**
 * Recalculates the days one punch can affect. Called when an admin approves
 * or rejects a flagged punch, so last week's summary is corrected at once
 * instead of staying wrong.
 *
 * A punch just after midnight may belong to the previous day's overnight
 * shift, so both that day and the day before are recalculated.
 */
export async function rollUpAroundPunch(membershipId: string, punchDate: string): Promise<void> {
  await pool.query(
    `SELECT rollup_attendance($1::date, NULL, $2), rollup_attendance($1::date - 1, NULL, $2)`,
    [punchDate, membershipId],
  );
}

/**
 * Recalculates a range of days for one member, skipping days that have not
 * happened yet. Called when leave is approved for dates already summarised.
 *
 * "Not happened yet" is judged in the organisation's own timezone. The
 * database server runs on UTC, where it can still be yesterday.
 */
export async function rollUpMemberDays(
  membershipId: string,
  firstDate: string,
  lastDate: string,
  timezone: string,
): Promise<void> {
  await pool.query(
    `SELECT rollup_attendance(day::date, NULL, $1)
       FROM generate_series($2::date, LEAST($3::date, (now() AT TIME ZONE $4)::date), interval '1 day') AS day`,
    [membershipId, firstDate, lastDate, timezone],
  );
}
