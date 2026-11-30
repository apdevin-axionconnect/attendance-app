import { afterAll, beforeAll, expect, test } from '@jest/globals';

import { pool } from '../../src/db/pool.ts';
import { sendClockOutReminders } from '../../src/jobs/clock-out-reminder.ts';
import {
  as,
  cleanUpTestData,
  createOrganisation,
  createSite,
  describeWithDatabase,
  joinOrganisation,
  signUp,
  type TestMembership,
  type TestUser,
} from './test-client.ts';

const ORGANISATION_TIMEZONE = 'Asia/Kolkata';

/** Exercise 8: leave requests, push tokens and the clock-out reminder. */
describeWithDatabase('leave, push tokens and reminders', () => {
  let admin: TestUser;
  let manager: TestUser;
  let staff: TestUser;
  let outsider: TestUser;
  let managerMembership: TestMembership;
  let staffMembership: TestMembership;
  let today: string;
  let staffLeaveId: string;

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    manager = await signUp('Mira Manager');
    staff = await signUp('Sam Staff');
    outsider = await signUp('Olive Outsider');

    const organisation = await createOrganisation(admin, 'Leave Test Co');
    managerMembership = await joinOrganisation(manager, organisation.invite_code);
    staffMembership = await joinOrganisation(staff, organisation.invite_code);
    await createOrganisation(outsider, 'Other Company');
    await as(admin).patch(`/api/members/${managerMembership.id}`, { role: 'manager' });

    // "Today" as the organisation sees it, which may differ from the server's date.
    const result = await pool.query<{ today: string }>('SELECT (now() AT TIME ZONE $1)::date::text AS today', [
      ORGANISATION_TIMEZONE,
    ]);
    today = result.rows[0].today;
  });

  afterAll(cleanUpTestData);

  // ----- Leave -----

  test('a request whose last day is before its first, with an impossible date, or in the past, is rejected', async () => {
    const backwards = await as(staff).post('/api/leave', { start_date: '2026-12-10', end_date: '2026-12-01' });
    const impossible = await as(staff).post('/api/leave', { start_date: '2026-02-31', end_date: '2026-03-01' });
    const inThePast = await as(staff).post('/api/leave', { start_date: '2020-01-06', end_date: '2020-01-07' });

    expect(backwards.status).toBe(400);
    expect(impossible.status).toBe(400);
    expect(inThePast.status).toBe(400);
    expect(inThePast.body.message).toBe('Leave cannot start in the past.');
  });

  test('staff can ask for leave and see it waiting', async () => {
    const created = await as(staff).post('/api/leave', { start_date: today, end_date: today, reason: 'Family event' });
    const mine = await as(staff).get('/api/leave/mine');

    expect(created.status).toBe(201);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0]).toMatchObject({ start_date: today, end_date: today, reason: 'Family event', status: 'pending' });
    staffLeaveId = mine.body[0].id;
  });

  test('only managers of the same organisation see the pending request', async () => {
    const forStaff = await as(staff).get('/api/leave/pending');
    const forAdmin = await as(admin).get('/api/leave/pending');
    const forOutsider = await as(outsider).get('/api/leave/pending');

    expect(forStaff.status).toBe(403);
    expect(forAdmin.body.map((request: { id: string }) => request.id)).toEqual([staffLeaveId]);
    expect(forOutsider.body).toEqual([]);
  });

  test('staff cannot approve leave, and neither can another organisation', async () => {
    const byStaff = await as(staff).patch(`/api/leave/${staffLeaveId}`, { status: 'approved' });
    const byOutsider = await as(outsider).patch(`/api/leave/${staffLeaveId}`, { status: 'approved' });

    expect(byStaff.status).toBe(403);
    expect(byOutsider.status).toBe(404);
  });

  test('a manager cannot approve their own leave; an admin decides it instead', async () => {
    await as(manager).post('/api/leave', { start_date: today, end_date: today });
    const pending = (await as(admin).get('/api/leave/pending')).body as { id: string; full_name: string }[];
    const managerLeave = pending.find((request) => request.full_name === 'Mira Manager') as { id: string };

    const byThemselves = await as(manager).patch(`/api/leave/${managerLeave.id}`, { status: 'approved' });
    const byAdmin = await as(admin).patch(`/api/leave/${managerLeave.id}`, { status: 'rejected' });

    expect(byThemselves.status).toBe(404);
    expect(byAdmin.status).toBe(200);
  });

  test('approving leave records who decided, and cannot be done twice', async () => {
    const approved = await as(manager).patch(`/api/leave/${staffLeaveId}`, { status: 'approved' });
    const again = await as(admin).patch(`/api/leave/${staffLeaveId}`, { status: 'rejected' });
    const stored = await pool.query('SELECT status, decided_by FROM leave_requests WHERE id = $1', [staffLeaveId]);

    expect(approved.status).toBe(200);
    expect(again.status).toBe(404);
    expect(stored.rows[0]).toEqual({ status: 'approved', decided_by: managerMembership.id });
  });

  test('an approved leave day shows in the monthly report as leave, not absent', async () => {
    const response = await as(admin).get(`/api/reports/monthly?month=${today.slice(0, 'YYYY-MM'.length)}`);
    const staffRow = response.body.find((row: { membership_id: string }) => row.membership_id === staffMembership.id);

    expect(staffRow.leave_days).toBe(1);
    expect(staffRow.absent_days).toBe(0);
  });

  // ----- Push tokens -----

  const phoneToken = `ExponentPushToken[apitest-${Date.now()}]`;

  async function ownerOf(token: string): Promise<string | undefined> {
    const result = await pool.query<{ user_id: string }>('SELECT user_id FROM push_tokens WHERE token = $1', [token]);
    return result.rows[0]?.user_id;
  }

  test('a push token must look like an Expo token and name a real platform', async () => {
    const badShape = await as(staff).put('/api/push-token', { token: 'not-a-token', platform: 'android' });
    const badPlatform = await as(staff).put('/api/push-token', { token: phoneToken, platform: 'windows' });

    expect(badShape.status).toBe(400);
    expect(badPlatform.status).toBe(400);
  });

  test('signing in registers the phone to that user', async () => {
    const response = await as(staff).put('/api/push-token', { token: phoneToken, platform: 'android' });

    expect(response.status).toBe(200);
    expect(await ownerOf(phoneToken)).toBe(staff.id);
  });

  test('when someone else signs in on the same phone, the phone moves to them', async () => {
    await as(admin).put('/api/push-token', { token: phoneToken, platform: 'android' });

    expect(await ownerOf(phoneToken)).toBe(admin.id);
  });

  test("a user cannot remove another user's phone", async () => {
    await as(staff).delete('/api/push-token', { token: phoneToken });

    expect(await ownerOf(phoneToken)).toBe(admin.id);
  });

  test('signing out removes the phone, so it gets no more notifications', async () => {
    const response = await as(admin).delete('/api/push-token', { token: phoneToken });

    expect(response.status).toBe(200);
    expect(await ownerOf(phoneToken)).toBeUndefined();
  });

  test('a user keeps at most five phones registered', async () => {
    for (let phone = 1; phone <= 6; phone += 1) {
      await as(staff).put('/api/push-token', { token: `ExponentPushToken[apitest-${Date.now()}-${phone}]`, platform: 'ios' });
    }
    const stored = await pool.query('SELECT count(*)::int AS phones FROM push_tokens WHERE user_id = $1', [staff.id]);

    expect(stored.rows[0].phones).toBe(5);
    await pool.query('DELETE FROM push_tokens WHERE user_id = $1', [staff.id]);
  });

  // ----- Clock-out reminder -----

  test('someone who forgot to clock out is reminded once, however often the job runs', async () => {
    const siteId = await createSite(admin, [staffMembership.id]);
    // A shift that started 11 hours ago and ended 3 hours ago, in the organisation's own time.
    const shift = await pool.query<{ id: string }>(
      `INSERT INTO shifts (org_id, name, start_time, end_time, grace_minutes)
       VALUES ($1, 'Ended', (now() AT TIME ZONE $2 - interval '11 hours')::time,
               (now() AT TIME ZONE $2 - interval '3 hours')::time, 10)
       RETURNING id`,
      [staffMembership.org_id, ORGANISATION_TIMEZONE],
    );
    await pool.query(
      `INSERT INTO shift_assignments (membership_id, shift_id, effective_from)
       VALUES ($1, $2, (now() AT TIME ZONE $3)::date - 2)`,
      [staffMembership.id, shift.rows[0].id, ORGANISATION_TIMEZONE],
    );
    // They clocked in just after the shift started and never clocked out.
    await pool.query(
      `INSERT INTO punches (org_id, membership_id, site_id, type, client_event_id, device_time,
                            latitude, longitude, is_offline)
       VALUES ($1, $2, $3, 'in', gen_random_uuid(), now() - interval '10 hours 50 minutes', 0, 0, true)`,
      [staffMembership.org_id, staffMembership.id, siteId],
    );

    async function remindersSent() {
      const result = await pool.query<{ sent_at: Date }>(
        'SELECT sent_at FROM clock_out_reminders WHERE membership_id = $1',
        [staffMembership.id],
      );
      return result.rows;
    }

    await sendClockOutReminders();
    const afterFirstRun = await remindersSent();
    await sendClockOutReminders();
    const afterSecondRun = await remindersSent();

    expect(afterFirstRun).toHaveLength(1);
    expect(afterSecondRun).toHaveLength(1);
    expect(afterSecondRun[0].sent_at).toEqual(afterFirstRun[0].sent_at);
  });
});
