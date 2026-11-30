import { afterAll, beforeAll, expect, test } from '@jest/globals';

import { pool } from '../../src/db/pool.ts';
import {
  as,
  cleanUpTestData,
  createOrganisation,
  createSite,
  describeWithDatabase,
  FAR_FROM_SITE,
  joinOrganisation,
  punchWithSelfie,
  signUp,
  type TestMembership,
  type TestUser,
} from './test-client.ts';

type ReportRow = {
  membership_id: string;
  present_days: number;
  late_days: number;
  half_days: number;
  absent_days: number;
  leave_days: number;
};

const ORGANISATION_TIMEZONE = 'Asia/Kolkata';

/** Exercises 6 and 7: the live board, reviewing flagged punches, shifts and the monthly report. */
describeWithDatabase('reviewing punches, shifts and reports', () => {
  let admin: TestUser;
  let manager: TestUser;
  let staff: TestUser;
  let outsider: TestUser;
  let adminMembership: TestMembership;
  let managerMembership: TestMembership;
  let staffMembership: TestMembership;
  let siteId: string;
  let staffFlaggedPunchId: string;
  let managerFlaggedPunchId: string;
  /** The current month as the organisation sees it, written "2026-11" the way the reports API names it. */
  let thisMonth: string;

  async function reportRowOf(membershipId: string): Promise<ReportRow> {
    const response = await as(admin).get(`/api/reports/monthly?month=${thisMonth}`);
    expect(response.status).toBe(200);
    return response.body.find((row: ReportRow) => row.membership_id === membershipId);
  }

  beforeAll(async () => {
    // Asked from the database in the organisation's timezone: near midnight the
    // server's own date can still be yesterday, or even last month.
    const result = await pool.query<{ month: string }>("SELECT to_char(now() AT TIME ZONE $1, 'YYYY-MM') AS month", [
      ORGANISATION_TIMEZONE,
    ]);
    thisMonth = result.rows[0].month;

    admin = await signUp('Asha Admin');
    manager = await signUp('Mira Manager');
    staff = await signUp('Sam Staff');
    outsider = await signUp('Olive Outsider');

    adminMembership = await createOrganisation(admin, 'Review Test Co');
    managerMembership = await joinOrganisation(manager, adminMembership.invite_code);
    staffMembership = await joinOrganisation(staff, adminMembership.invite_code);
    await createOrganisation(outsider, 'Other Company');

    const promoted = await as(admin).patch(`/api/members/${managerMembership.id}`, { role: 'manager' });
    expect(promoted.status).toBe(200);
    siteId = await createSite(admin, [managerMembership.id, staffMembership.id]);
  });

  afterAll(cleanUpTestData);

  // ----- The live board -----

  test('staff cannot see the board', async () => {
    const response = await as(staff).get('/api/board');

    expect(response.status).toBe(403);
  });

  test('before anyone clocks in, everyone is shown as not arrived', async () => {
    const response = await as(admin).get('/api/board');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(3);
    expect(response.body.every((entry: { state: string }) => entry.state === 'not_arrived')).toBe(true);
  });

  test('after a clock-in the board shows that person as in', async () => {
    const punch = await punchWithSelfie(staff, siteId, { type: 'in', position: FAR_FROM_SITE });
    staffFlaggedPunchId = punch.body.id;

    const board = await as(manager).get('/api/board');
    const staffEntry = board.body.find((entry: { membership_id: string }) => entry.membership_id === staffMembership.id);

    expect(punch.body.status).toBe('flagged');
    expect(staffEntry.state).toBe('in');
  });

  // ----- Reviewing flagged punches -----

  test('the flagged queue shows who, where, why and when it reached the server', async () => {
    const response = await as(admin).get('/api/punches/flagged');
    const item = response.body.find((punch: { id: string }) => punch.id === staffFlaggedPunchId);

    expect(item.full_name).toBe('Sam Staff');
    expect(item.site_name).toBe('Main Shop');
    expect(item.flag_reason).toBe('outside geofence');
    expect(item.has_selfie).toBe(true);
    expect(item.server_time).toBeDefined();
  });

  test('neither staff nor another organisation can review a flagged punch', async () => {
    const byStaff = await as(staff).patch(`/api/punches/${staffFlaggedPunchId}/review`, { status: 'accepted' });
    const byOutsider = await as(outsider).patch(`/api/punches/${staffFlaggedPunchId}/review`, { status: 'accepted' });

    expect(byStaff.status).toBe(403);
    expect(byOutsider.status).toBe(404);
  });

  test('a manager cannot approve their own flagged punch', async () => {
    const punch = await punchWithSelfie(manager, siteId, { type: 'in', position: FAR_FROM_SITE });
    managerFlaggedPunchId = punch.body.id;

    const response = await as(manager).patch(`/api/punches/${managerFlaggedPunchId}/review`, { status: 'accepted' });
    const stored = await pool.query('SELECT status FROM punches WHERE id = $1', [managerFlaggedPunchId]);

    expect(response.status).toBe(404);
    expect(stored.rows[0].status).toBe('flagged');
  });

  test("a manager can approve someone else's punch, and the review is recorded", async () => {
    const response = await as(manager).patch(`/api/punches/${staffFlaggedPunchId}/review`, { status: 'accepted' });
    const stored = await pool.query('SELECT status, reviewed_by, reviewed_at FROM punches WHERE id = $1', [
      staffFlaggedPunchId,
    ]);

    expect(response.status).toBe(200);
    expect(stored.rows[0].status).toBe('accepted');
    expect(stored.rows[0].reviewed_by).toBe(managerMembership.id);
    expect(stored.rows[0].reviewed_at).not.toBeNull();
  });

  test('a punch cannot be reviewed twice', async () => {
    const response = await as(admin).patch(`/api/punches/${staffFlaggedPunchId}/review`, { status: 'rejected' });

    expect(response.status).toBe(404);
  });

  test('the approved punch counts in the report as a day at work', async () => {
    const row = await reportRowOf(staffMembership.id);

    expect(row.present_days + row.late_days + row.half_days).toBe(1);
    expect(row.absent_days).toBe(0);
  });

  test("rejecting a punch corrects that day's summary at once, with no manual refresh", async () => {
    const response = await as(admin).patch(`/api/punches/${managerFlaggedPunchId}/review`, { status: 'rejected' });
    const row = await reportRowOf(managerMembership.id);

    expect(response.status).toBe(200);
    expect(row.absent_days).toBe(1);
    expect(row.present_days + row.late_days + row.half_days).toBe(0);
  });

  test('an admin, who has nobody above them, may review their own punch', async () => {
    const punch = await punchWithSelfie(admin, siteId, { type: 'in', position: FAR_FROM_SITE });

    const response = await as(admin).patch(`/api/punches/${punch.body.id}/review`, { status: 'accepted' });

    expect(response.status).toBe(200);
  });

  // ----- A member's day -----

  test("a manager can open a member's timeline; another organisation cannot", async () => {
    const path = `/api/members/${staffMembership.id}/punches`;

    const forManager = await as(manager).get(path);
    const forOutsider = await as(outsider).get(path);

    expect(forManager.status).toBe(200);
    expect(forManager.body.full_name).toBe('Sam Staff');
    expect(forManager.body.punches).toHaveLength(1);
    expect(forOutsider.status).toBe(404);
  });

  test('a date that is badly written or does not exist is rejected', async () => {
    const path = `/api/members/${staffMembership.id}/punches`;

    const words = await as(admin).get(`${path}?date=tomorrow`);
    const impossible = await as(admin).get(`${path}?date=2026-02-31`);

    expect(words.status).toBe(400);
    expect(impossible.status).toBe(400);
  });

  // ----- Shifts -----

  test('staff cannot create a shift, and a badly written time is rejected', async () => {
    const dayShift = { name: 'Day', start_time: '09:00', end_time: '17:00', grace_minutes: 10 };

    const byStaff = await as(staff).post('/api/shifts', dayShift);
    const badTime = await as(admin).post('/api/shifts', { ...dayShift, start_time: '9am' });

    expect(byStaff.status).toBe(403);
    expect(badTime.status).toBe(400);
  });

  test('a shift can be created once; a second with the same name is refused', async () => {
    const dayShift = { name: 'Day', start_time: '09:00', end_time: '17:00', grace_minutes: 10 };

    const first = await as(admin).post('/api/shifts', dayShift);
    const duplicate = await as(admin).post('/api/shifts', dayShift);

    expect(first.status).toBe(201);
    expect(duplicate.status).toBe(409);
  });

  test('a member is on one shift at a time: moving them leaves the old shift empty', async () => {
    await as(admin).post('/api/shifts', { name: 'Night', start_time: '22:00', end_time: '06:00', grace_minutes: 5 });
    const shifts = (await as(admin).get('/api/shifts')).body as { id: string; name: string }[];
    const day = shifts.find((shift) => shift.name === 'Day') as { id: string };
    const night = shifts.find((shift) => shift.name === 'Night') as { id: string };

    await as(admin).put(`/api/shifts/${day.id}/members/${staffMembership.id}`);
    await as(admin).put(`/api/shifts/${night.id}/members/${staffMembership.id}`);
    const after = (await as(admin).get('/api/shifts')).body as { name: string; assigned_count: number }[];

    expect(after.find((shift) => shift.name === 'Day')?.assigned_count).toBe(0);
    expect(after.find((shift) => shift.name === 'Night')?.assigned_count).toBe(1);
  });

  test('several people can be put on a shift at once; one unknown id moves nobody', async () => {
    const shifts = (await as(admin).get('/api/shifts')).body as { id: string; name: string }[];
    const day = shifts.find((shift) => shift.name === 'Day') as { id: string };
    const everyone = [adminMembership.id, managerMembership.id, staffMembership.id];
    const countOn = async (name: string) =>
      ((await as(admin).get('/api/shifts')).body as { name: string; assigned_count: number }[]).find(
        (shift) => shift.name === name,
      )?.assigned_count;

    const withStranger = await as(admin).put(`/api/shifts/${day.id}/members`, {
      membership_ids: [...everyone, '00000000-0000-4000-8000-000000000000'],
    });
    const afterFailure = await countOn('Day');
    const byStaff = await as(staff).put(`/api/shifts/${day.id}/members`, { membership_ids: everyone });
    const empty = await as(admin).put(`/api/shifts/${day.id}/members`, { membership_ids: [] });
    const moved = await as(admin).put(`/api/shifts/${day.id}/members`, { membership_ids: everyone });
    const again = await as(admin).put(`/api/shifts/${day.id}/members`, { membership_ids: everyone });

    expect(withStranger.status).toBe(404);
    expect(afterFailure).toBe(0);
    expect(byStaff.status).toBe(403);
    expect(empty.status).toBe(400);
    expect(moved.body.moved).toBe(3);
    expect(await countOn('Day')).toBe(3);
    expect(await countOn('Night')).toBe(0);
    // Doing it twice changes nothing more.
    expect(again.body.moved).toBe(0);

    // Staff go back to Night, where the next test expects them.
    const night = shifts.find((shift) => shift.name === 'Night') as { id: string };
    await as(admin).put(`/api/shifts/${night.id}/members/${staffMembership.id}`);
  });

  test('everyone can read the shift they are on; someone on no shift gets none', async () => {
    const forStaff = await as(staff).get('/api/my-shift');
    const forOutsider = await as(outsider).get('/api/my-shift');
    const signedOut = await as(null).get('/api/my-shift');

    expect(forStaff.body).toEqual({ name: 'Night', start_time: '22:00', end_time: '06:00' });
    expect(forOutsider.status).toBe(200);
    expect(forOutsider.body).toBeNull();
    expect(signedOut.status).toBe(401);
  });

  test("another organisation cannot see this organisation's shift", async () => {
    const shifts = (await as(admin).get('/api/shifts')).body as { id: string }[];

    const response = await as(outsider).get(`/api/shifts/${shifts[0].id}`);

    expect(response.status).toBe(404);
  });

  // ----- Reports -----

  test('staff cannot read the report, and another organisation sees only itself', async () => {
    const forStaff = await as(staff).get(`/api/reports/monthly?month=${thisMonth}`);
    const forOutsider = await as(outsider).get(`/api/reports/monthly?month=${thisMonth}`);

    expect(forStaff.status).toBe(403);
    expect(forOutsider.body).toHaveLength(1);
  });

  test("the week is seven days in a row from Monday, holding only the caller's own minutes", async () => {
    const empty = await as(staff).get('/api/attendance/week');
    const monday: string = empty.body[0].work_date;

    // One summary line for staff and one for the manager, both on Monday.
    for (const [membershipId, minutes] of [[staffMembership.id, 111], [managerMembership.id, 222]] as const) {
      await pool.query(
        `INSERT INTO attendance_days (membership_id, work_date, org_id, worked_minutes, status)
         SELECT id, $2, org_id, $3, 'present' FROM memberships WHERE id = $1
         ON CONFLICT (membership_id, work_date) DO UPDATE SET worked_minutes = EXCLUDED.worked_minutes`,
        [membershipId, monday, minutes],
      );
    }

    const forStaff = await as(staff).get('/api/attendance/week');
    const forManager = await as(manager).get('/api/attendance/week');
    const signedOut = await as(null).get('/api/attendance/week');

    const dates: string[] = forStaff.body.map((day: { work_date: string }) => day.work_date);
    const dayNumbers = dates.map((date) => Date.parse(`${date}T00:00:00Z`) / 86_400_000);

    expect(dates).toHaveLength(7);
    expect(new Date(`${monday}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(dayNumbers.map((day) => day - dayNumbers[0])).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(forStaff.body[0].worked_minutes).toBe(111);
    expect(forManager.body[0].worked_minutes).toBe(222);
    expect(forStaff.body[1].worked_minutes).toBe(0);
    expect(signedOut.status).toBe(401);
  });

  test("my month lists my own closed days and nobody else's", async () => {
    const week = await as(staff).get('/api/attendance/week');
    const monday: string = week.body[0].work_date;
    const month = monday.slice(0, 'YYYY-MM'.length);

    const forStaff = await as(staff).get(`/api/attendance/month?month=${month}`);
    const forOutsider = await as(outsider).get(`/api/attendance/month?month=${month}`);
    const badMonth = await as(staff).get('/api/attendance/month?month=soon');

    // The previous test gave staff 111 minutes and the manager 222 on that Monday.
    const staffMonday = forStaff.body.find((day: { work_date: string }) => day.work_date === monday);
    expect(staffMonday).toEqual({ work_date: monday, status: 'present', worked_minutes: 111 });
    expect(forStaff.body.every((day: { work_date: string }) => day.work_date.startsWith(month))).toBe(true);
    expect(forOutsider.body.find((day: { work_date: string }) => day.work_date === monday)).toBeUndefined();
    expect(badMonth.status).toBe(400);
  });

  test('the board and the report can be narrowed to one site', async () => {
    // Staff were assigned to the first site in the setup. A new site has only its creator, the admin.
    const otherSite = await createSite(admin, []);
    const boardAtFirst = await as(admin).get(`/api/board?site_id=${siteId}`);
    const boardAtSecond = await as(admin).get(`/api/board?site_id=${otherSite}`);
    const reportAtSecond = await as(admin).get(`/api/reports/monthly?month=${thisMonth}&site_id=${otherSite}`);
    const badId = await as(admin).get('/api/board?site_id=not-an-id');
    const foreignSite = await as(outsider).get(`/api/board?site_id=${siteId}`);

    const namesAtFirst: string[] = boardAtFirst.body.map((entry: { membership_id: string }) => entry.membership_id);
    expect(namesAtFirst).toContain(staffMembership.id);
    expect(boardAtSecond.body.map((entry: { membership_id: string }) => entry.membership_id)).toEqual([adminMembership.id]);
    expect(reportAtSecond.body.map((row: { membership_id: string }) => row.membership_id)).toEqual([adminMembership.id]);
    expect(badId.status).toBe(400);
    // Another organisation asking about this site sees nobody, not this organisation's people.
    expect(foreignSite.body).toEqual([]);
  });

  test('a report for any run of days adds up the same summary lines as the monthly one', async () => {
    const week = await as(staff).get('/api/attendance/week');
    const monday: string = week.body[0].work_date;
    const sunday: string = week.body[6].work_date;

    const range = await as(admin).get(`/api/reports/range?from=${monday}&to=${sunday}`);
    const oneDay = await as(admin).get(`/api/reports/range?from=${monday}&to=${monday}`);
    const backwards = await as(admin).get(`/api/reports/range?from=${sunday}&to=${monday}`);
    const tooLong = await as(admin).get('/api/reports/range?from=2026-01-01&to=2026-12-31');
    const byStaff = await as(staff).get(`/api/reports/range?from=${monday}&to=${sunday}`);

    // An earlier test gave staff 111 minutes on that Monday.
    const staffLine = (rows: { membership_id: string; worked_minutes: number }[]) =>
      rows.find((row) => row.membership_id === staffMembership.id);
    expect(range.status).toBe(200);
    expect(staffLine(oneDay.body)?.worked_minutes).toBe(111);
    expect(staffLine(range.body)?.worked_minutes).toBeGreaterThanOrEqual(111);
    expect(backwards.status).toBe(400);
    expect(tooLong.status).toBe(400);
    expect(byStaff.status).toBe(403);
  });

  test('a badly written month is rejected', async () => {
    const response = await as(admin).get('/api/reports/monthly?month=November');

    expect(response.status).toBe(400);
  });

  test('refreshing the month twice gives the same figures', async () => {
    const first = await as(admin).post(`/api/reports/refresh?month=${thisMonth}`);
    const rowAfterFirst = await reportRowOf(staffMembership.id);
    const second = await as(admin).post(`/api/reports/refresh?month=${thisMonth}`);
    const rowAfterSecond = await reportRowOf(staffMembership.id);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(rowAfterSecond).toEqual(rowAfterFirst);
  });

  test('a person is not counted absent for days before they joined', async () => {
    const row = await reportRowOf(adminMembership.id);
    const daysOnRecord = row.present_days + row.late_days + row.half_days + row.absent_days + row.leave_days;

    expect(daysOnRecord).toBeLessThanOrEqual(2); // today, and yesterday at most if the test ran over midnight
  });
});
