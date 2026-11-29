import { pool } from '../db/pool.ts';
import { sendPush } from '../notifications/send-push.ts';

/**
 * Hourly job: remind people who clocked in but never clocked out
 * (Exercise 8).
 *
 * Someone is reminded when all of these are true:
 *   - they are on a shift that ended between 2 and 12 hours ago
 *   - their latest punch for that work date is not a clock-out
 *   - they have not been reminded for that work date already
 *
 * "Sent only once" is guaranteed by the database, not by timing. The single
 * statement below inserts a row into clock_out_reminders for each person
 * and returns only the rows it actually inserted. A later run (or a second
 * server running the same job) hits the primary key, inserts nothing, gets
 * nothing back, and so sends nothing.
 */
export async function sendClockOutReminders(): Promise<number> {
  const claimed = await pool.query<{ user_id: string }>(
    `WITH on_shift AS (
       SELECT m.id AS membership_id,
              day.work_date,
              work_day_start(day.work_date, s.start_time, o.timezone) AS window_start,
              -- the moment the shift ends; an overnight shift ends the next day
              (day.work_date::timestamp + s.end_time
                 + CASE WHEN s.end_time <= s.start_time THEN interval '1 day' ELSE interval '0' END
              ) AT TIME ZONE o.timezone AS shift_end
         FROM memberships m
         JOIN organisations o ON o.id = m.org_id
         JOIN shift_assignments a ON a.membership_id = m.id AND a.effective_to IS NULL
         JOIN shifts s ON s.id = a.shift_id
         -- today and yesterday, in the organisation's own timezone
         CROSS JOIN LATERAL (
           VALUES ((now() AT TIME ZONE o.timezone)::date),
                  ((now() AT TIME ZONE o.timezone)::date - 1)
         ) AS day(work_date)
        WHERE m.status = 'active'
     ),
     newly_claimed AS (
       INSERT INTO clock_out_reminders (membership_id, work_date)
       SELECT x.membership_id, x.work_date
         FROM on_shift x
        WHERE now() > x.shift_end + interval '2 hours'
          AND now() < x.shift_end + interval '12 hours'
          AND (SELECT p.type
                 FROM punches p
                WHERE p.membership_id = x.membership_id
                  AND p.status <> 'rejected'
                  AND p.punched_at >= x.window_start
                  AND p.punched_at <  x.window_start + interval '24 hours'
                ORDER BY p.punched_at DESC
                LIMIT 1) IN ('in', 'break_start', 'break_end')
       ON CONFLICT (membership_id, work_date) DO NOTHING
       RETURNING membership_id
     )
     SELECT m.user_id
       FROM newly_claimed c
       JOIN memberships m ON m.id = c.membership_id`,
  );

  const userIds = claimed.rows.map((row) => row.user_id);
  await sendPush(userIds, {
    title: 'Did you forget to clock out?',
    body: 'Your shift has ended but you are still clocked in. Open Attendance to clock out.',
    screen: '/',
  });
  return userIds.length;
}
