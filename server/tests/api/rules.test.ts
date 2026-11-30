import { afterAll, beforeAll, expect, test } from '@jest/globals';

import { pool } from '../../src/db/pool.ts';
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
const DEFAULT_RULES = { half_day_percent: 50, overtime_grace_minutes: 0, face_mismatch_action: 'flag' };

/** The attendance rules an organisation can set, and their effect on the daily summary. */
describeWithDatabase('attendance rules', () => {
  let admin: TestUser;
  let manager: TestUser;
  let staff: TestUser;
  let outsider: TestUser;
  let orgId: string;
  let managerMembership: TestMembership;
  let staffMembership: TestMembership;
  let siteId: string;
  let today: string;

  /** Stores a punch directly, at a clock time in the organisation's own day. */
  async function storePunch(membershipId: string, type: 'in' | 'out', clockTime: string) {
    await pool.query(
      `INSERT INTO punches (org_id, membership_id, site_id, type, client_event_id, device_time, latitude, longitude, is_offline)
       VALUES ($1, $2, $3, $4, gen_random_uuid(), ($5::date + $6::time) AT TIME ZONE $7, 0, 0, true)`,
      [orgId, membershipId, siteId, type, today, clockTime, ORGANISATION_TIMEZONE],
    );
  }

  /** Summarises today again and returns one member's line. */
  async function summaryOf(membershipId: string) {
    await pool.query('SELECT rollup_attendance($1::date, $2)', [today, orgId]);
    const result = await pool.query(
      'SELECT status, worked_minutes, overtime_minutes FROM attendance_days WHERE membership_id = $1 AND work_date = $2',
      [membershipId, today],
    );
    return result.rows[0];
  }

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    manager = await signUp('Mira Manager');
    staff = await signUp('Sam Staff');
    outsider = await signUp('Olive Outsider');

    const organisation = await createOrganisation(admin, 'Rules Test Co');
    managerMembership = await joinOrganisation(manager, organisation.invite_code);
    staffMembership = await joinOrganisation(staff, organisation.invite_code);
    await as(admin).patch(`/api/members/${managerMembership.id}`, { role: 'manager' });
    siteId = await createSite(admin, [managerMembership.id, staffMembership.id]);
    await createOrganisation(outsider, 'Other Company');

    const found = await pool.query<{ org_id: string; today: string }>(
      'SELECT org_id, (now() AT TIME ZONE $2)::date::text AS today FROM memberships WHERE id = $1',
      [staffMembership.id, ORGANISATION_TIMEZONE],
    );
    orgId = found.rows[0].org_id;
    today = found.rows[0].today;

    // Both are on an 8-hour day shift, 09:00 to 17:00.
    await as(admin).post('/api/shifts', { name: 'Day', start_time: '09:00', end_time: '17:00', grace_minutes: 10 });
    const shifts = (await as(admin).get('/api/shifts')).body as { id: string }[];
    await as(admin).put(`/api/shifts/${shifts[0].id}/members/${staffMembership.id}`);
    await as(admin).put(`/api/shifts/${shifts[0].id}/members/${managerMembership.id}`);

    // Staff work 5 hours 30 minutes; the manager works 8 hours 20 minutes.
    await storePunch(staffMembership.id, 'in', '09:00');
    await storePunch(staffMembership.id, 'out', '14:30');
    await storePunch(managerMembership.id, 'in', '09:00');
    await storePunch(managerMembership.id, 'out', '17:20');
  });

  afterAll(cleanUpTestData);

  test('a new organisation starts with the rules the app always had', async () => {
    const rules = await as(admin).get('/api/organisations/rules');

    expect(rules.status).toBe(200);
    expect(rules.body).toEqual(DEFAULT_RULES);
  });

  test('managers can read the rules but only an admin can change them; staff can do neither', async () => {
    const readByManager = await as(manager).get('/api/organisations/rules');
    const changeByManager = await as(manager).put('/api/organisations/rules', DEFAULT_RULES);
    const readByStaff = await as(staff).get('/api/organisations/rules');
    const changeByStaff = await as(staff).put('/api/organisations/rules', DEFAULT_RULES);
    const signedOut = await as(null).put('/api/organisations/rules', DEFAULT_RULES);

    expect(readByManager.status).toBe(200);
    expect(changeByManager.status).toBe(403);
    expect(readByStaff.status).toBe(403);
    expect(changeByStaff.status).toBe(403);
    expect(signedOut.status).toBe(401);
  });

  test('values outside the allowed range are refused, and nothing is changed', async () => {
    const tooLow = await as(admin).put('/api/organisations/rules', { ...DEFAULT_RULES, half_day_percent: 5 });
    const tooHigh = await as(admin).put('/api/organisations/rules', { ...DEFAULT_RULES, overtime_grace_minutes: 500 });
    const badChoice = await as(admin).put('/api/organisations/rules', { ...DEFAULT_RULES, face_mismatch_action: 'ignore' });

    expect(tooLow.status).toBe(400);
    expect(tooHigh.status).toBe(400);
    expect(badChoice.status).toBe(400);
    expect((await as(admin).get('/api/organisations/rules')).body).toEqual(DEFAULT_RULES);
  });

  test('with the default rules, 5h30 of an 8h shift is a full day and 20 extra minutes are overtime', async () => {
    expect(await summaryOf(staffMembership.id)).toEqual({ status: 'present', worked_minutes: 330, overtime_minutes: 0 });
    expect(await summaryOf(managerMembership.id)).toEqual({ status: 'present', worked_minutes: 500, overtime_minutes: 20 });
  });

  test('raising the half-day share to 75% makes the same 5h30 a half day', async () => {
    const changed = await as(admin).put('/api/organisations/rules', { ...DEFAULT_RULES, half_day_percent: 75 });

    expect(changed.body.half_day_percent).toBe(75);
    expect(await summaryOf(staffMembership.id)).toMatchObject({ status: 'half_day', worked_minutes: 330 });
    // 8h20 is still well over 75% of the shift.
    expect(await summaryOf(managerMembership.id)).toMatchObject({ status: 'present' });
  });

  test('extra time within the overtime grace is not overtime; beyond it, all of it counts', async () => {
    await as(admin).put('/api/organisations/rules', { ...DEFAULT_RULES, overtime_grace_minutes: 30 });
    const within = await summaryOf(managerMembership.id);

    await as(admin).put('/api/organisations/rules', { ...DEFAULT_RULES, overtime_grace_minutes: 15 });
    const beyond = await summaryOf(managerMembership.id);

    expect(within).toMatchObject({ worked_minutes: 500, overtime_minutes: 0 });
    expect(beyond).toMatchObject({ worked_minutes: 500, overtime_minutes: 20 });
  });

  test("one organisation's rules do not touch another's", async () => {
    await as(admin).put('/api/organisations/rules', { ...DEFAULT_RULES, half_day_percent: 80 });

    expect((await as(outsider).get('/api/organisations/rules')).body).toEqual(DEFAULT_RULES);
  });
});
