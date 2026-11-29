/**
 * Proves the TypeScript policy engine and the SQL roll-up agree.
 *
 * Run with: npm run test:policy   (in server/, needs the database)
 *
 * For every example day in mobile/src/lib/attendance-policy/example-days.ts
 * it writes the punches into a throwaway organisation, runs
 * rollup_attendance on the database, and compares the stored row with the
 * expected answer the TypeScript tests use. Everything it creates is deleted
 * at the end.
 */
import { randomUUID } from 'node:crypto';

import { EXAMPLE_DAYS } from '../../mobile/src/lib/attendance-policy/example-days.ts';
import { pool } from '../src/db/pool.ts';

const TIMEZONE = 'Asia/Kolkata';
/** Each example gets its own date, counting back from this one, so they never mix. */
const LAST_TEST_DATE = '2026-06-30';

async function createThrowawayOrganisation() {
  const userId = randomUUID();
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     VALUES ($1, 'Policy Check', $2, false, now(), now())`,
    [userId, `policy-check-${userId}@e2etest.example`],
  );
  const org = await pool.query(
    `INSERT INTO organisations (name, timezone) VALUES ('Policy Check Org', $1) RETURNING id`,
    [TIMEZONE],
  );
  const orgId: string = org.rows[0].id;
  // Joined well before the test dates: the roll-up skips days before a member joined.
  const membership = await pool.query(
    `INSERT INTO memberships (org_id, user_id, role, joined_at)
     VALUES ($1, $2, 'staff', '2026-01-01') RETURNING id`,
    [orgId, userId],
  );
  const site = await pool.query(
    `INSERT INTO sites (org_id, name, latitude, longitude) VALUES ($1, 'Test Site', 0, 0) RETURNING id`,
    [orgId],
  );
  return { userId, orgId, membershipId: membership.rows[0].id as string, siteId: site.rows[0].id as string };
}

async function removeThrowawayOrganisation(orgId: string, userId: string) {
  await pool.query('DELETE FROM organisations WHERE id = $1', [orgId]);
  await pool.query('DELETE FROM "user" WHERE id = $1', [userId]);
}

async function main() {
  const test = await createThrowawayOrganisation();
  let failures = 0;

  try {
    for (const [index, example] of EXAMPLE_DAYS.entries()) {
      const dateResult = await pool.query<{ work_date: string }>(
        `SELECT ($1::date - $2::int)::text AS work_date`,
        [LAST_TEST_DATE, index],
      );
      const workDate = dateResult.rows[0].work_date;

      // The member's shift for exactly this date.
      await pool.query('DELETE FROM shift_assignments WHERE membership_id = $1', [test.membershipId]);
      if (example.shift) {
        const shift = await pool.query(
          `INSERT INTO shifts (org_id, name, start_time, end_time, grace_minutes)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [test.orgId, `shift-${index}`, example.shift.start, example.shift.end, example.shift.graceMinutes],
        );
        await pool.query(
          `INSERT INTO shift_assignments (membership_id, shift_id, effective_from, effective_to)
           VALUES ($1, $2, $3, $3)`,
          [test.membershipId, shift.rows[0].id, workDate],
        );
      }

      if (example.isOnApprovedLeave) {
        await pool.query(
          `INSERT INTO leave_requests (org_id, membership_id, start_date, end_date, status)
           VALUES ($1, $2, $3, $3, 'approved')`,
          [test.orgId, test.membershipId, workDate],
        );
      }

      // Offline punches, so punched_at is exactly the time written in the example.
      for (const punch of example.punches) {
        await pool.query(
          `INSERT INTO punches (org_id, membership_id, site_id, type, client_event_id, device_time,
                                latitude, longitude, is_offline)
           VALUES ($1, $2, $3, $4, gen_random_uuid(),
                   (($5::date + $6::int)::timestamp + $7::time) AT TIME ZONE $8, 0, 0, true)`,
          [test.orgId, test.membershipId, test.siteId, punch.type, workDate, punch.nextDay ? 1 : 0, punch.time, TIMEZONE],
        );
      }

      await pool.query('SELECT rollup_attendance($1::date, $2)', [workDate, test.orgId]);
      // Twice on purpose: the roll-up must give the same row when repeated.
      await pool.query('SELECT rollup_attendance($1::date, $2)', [workDate, test.orgId]);

      const stored = await pool.query(
        `SELECT status, worked_minutes, overtime_minutes, count(*) OVER () AS row_count
           FROM attendance_days WHERE membership_id = $1 AND work_date = $2`,
        [test.membershipId, workDate],
      );
      const row = stored.rows[0];
      const matches =
        Number(row.row_count) === 1 &&
        row.status === example.expected.status &&
        row.worked_minutes === example.expected.workedMinutes &&
        row.overtime_minutes === example.expected.overtimeMinutes;

      if (!matches) {
        failures += 1;
      }
      console.log(
        `${matches ? 'ok  ' : 'FAIL'}  ${example.name}: SQL gave ${row.status}, ` +
          `${row.worked_minutes} worked, ${row.overtime_minutes} overtime`,
      );
    }
  } finally {
    await removeThrowawayOrganisation(test.orgId, test.userId);
    await pool.end();
  }

  console.log(failures === 0 ? '\nSQL and TypeScript agree on every example day.' : `\n${failures} example(s) disagree.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

await main();
