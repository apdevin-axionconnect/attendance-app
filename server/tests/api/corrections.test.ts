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

type Correction = { id: string; status: string; type: string; reason: string; full_name?: string; site_name: string };

const ONE_HOUR_MS = 60 * 60 * 1000;

/** Correction requests: asking for a missed punch to be added, and deciding the request. */
describeWithDatabase('correction requests', () => {
  let admin: TestUser;
  let manager: TestUser;
  let staff: TestUser;
  let outsider: TestUser;
  let managerMembership: TestMembership;
  let staffMembership: TestMembership;
  let siteId: string;
  let otherOrganisationSiteId: string;
  /** Two hours ago: a time a person could plausibly have forgotten to punch at. */
  let missedTime: string;

  function request(user: TestUser, overrides: object = {}) {
    return as(user).post('/api/corrections', {
      site_id: siteId,
      type: 'out',
      punched_at: missedTime,
      reason: 'Forgot to clock out',
      ...overrides,
    });
  }

  async function pendingFor(user: TestUser): Promise<Correction[]> {
    return (await as(user).get('/api/corrections/pending')).body;
  }

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    manager = await signUp('Mira Manager');
    staff = await signUp('Sam Staff');
    outsider = await signUp('Olive Outsider');

    const organisation = await createOrganisation(admin, 'Correction Test Co');
    managerMembership = await joinOrganisation(manager, organisation.invite_code);
    staffMembership = await joinOrganisation(staff, organisation.invite_code);
    await as(admin).patch(`/api/members/${managerMembership.id}`, { role: 'manager' });
    siteId = await createSite(admin, [managerMembership.id, staffMembership.id]);

    await createOrganisation(outsider, 'Other Company');
    otherOrganisationSiteId = await createSite(outsider, []);

    missedTime = new Date(Date.now() - 2 * ONE_HOUR_MS).toISOString();
  });

  afterAll(cleanUpTestData);

  test('a request must be complete, recent, not in the future, and for a site the person is assigned to', async () => {
    const noReason = await request(staff, { reason: '' });
    const badType = await request(staff, { type: 'lunch' });
    const tomorrow = await request(staff, { punched_at: new Date(Date.now() + 2 * ONE_HOUR_MS).toISOString() });
    const lastYear = await request(staff, { punched_at: '2025-01-05T09:00:00Z' });
    const foreignSite = await request(staff, { site_id: otherOrganisationSiteId });
    const signedOut = await request(null as unknown as TestUser);

    expect(noReason.status).toBe(400);
    expect(badType.status).toBe(400);
    expect(tomorrow.status).toBe(400);
    expect(lastYear.status).toBe(400);
    expect(foreignSite.status).toBe(400);
    expect(signedOut.status).toBe(401);
  });

  test('a request adds no punch by itself: it waits for a decision', async () => {
    const created = await request(staff);
    const mine: Correction[] = (await as(staff).get('/api/corrections/mine')).body;
    const today = await as(staff).get('/api/punches/today');

    expect(created.status).toBe(201);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ status: 'pending', type: 'out', reason: 'Forgot to clock out', site_name: 'Main Shop' });
    expect(today.body).toEqual([]);
  });

  test('staff cannot see or decide requests, and another organisation sees none of them', async () => {
    const [pending] = await pendingFor(admin);

    const listByStaff = await as(staff).get('/api/corrections/pending');
    const decideByStaff = await as(staff).patch(`/api/corrections/${pending.id}`, { status: 'approved' });
    const decideByOutsider = await as(outsider).patch(`/api/corrections/${pending.id}`, { status: 'approved' });

    expect(pending.full_name).toBe('Sam Staff');
    expect(listByStaff.status).toBe(403);
    expect(decideByStaff.status).toBe(403);
    expect(await pendingFor(outsider)).toEqual([]);
    expect(decideByOutsider.status).toBe(404);
    expect((await pendingFor(admin))[0].status).toBe('pending');
  });

  test('approving adds one accepted punch at the requested time, marked as a manual correction with who approved', async () => {
    const [pending] = await pendingFor(manager);

    const approved = await as(manager).patch(`/api/corrections/${pending.id}`, { status: 'approved' });
    const punch = await pool.query(
      `SELECT type, status, flag_reason, punched_at, reviewed_by FROM punches WHERE membership_id = $1`,
      [staffMembership.id],
    );
    const mine: Correction[] = (await as(staff).get('/api/corrections/mine')).body;

    expect(approved.status).toBe(200);
    expect(punch.rows).toHaveLength(1);
    expect(punch.rows[0]).toMatchObject({
      type: 'out',
      status: 'accepted',
      flag_reason: 'manual correction',
      reviewed_by: managerMembership.id,
    });
    expect(new Date(punch.rows[0].punched_at).toISOString()).toBe(missedTime);
    expect(mine[0].status).toBe('approved');
  });

  test('a request is decided once: a second decision is refused and adds no second punch', async () => {
    const mine: Correction[] = (await as(staff).get('/api/corrections/mine')).body;

    const again = await as(admin).patch(`/api/corrections/${mine[0].id}`, { status: 'approved' });
    const punches = await pool.query('SELECT count(*)::int AS count FROM punches WHERE membership_id = $1', [
      staffMembership.id,
    ]);

    expect(again.status).toBe(404);
    expect(punches.rows[0].count).toBe(1);
  });

  test('rejecting adds no punch', async () => {
    await request(staff, { type: 'in', reason: 'Phone was dead' });
    const [pending] = await pendingFor(admin);

    const rejected = await as(admin).patch(`/api/corrections/${pending.id}`, { status: 'rejected' });
    const punches = await pool.query('SELECT count(*)::int AS count FROM punches WHERE membership_id = $1', [
      staffMembership.id,
    ]);

    expect(rejected.status).toBe(200);
    expect(punches.rows[0].count).toBe(1);
    expect(await pendingFor(admin)).toEqual([]);
  });

  test('a manager cannot approve their own request, but an admin can approve it for them', async () => {
    await request(manager);
    const [pending] = await pendingFor(manager);

    const byThemselves = await as(manager).patch(`/api/corrections/${pending.id}`, { status: 'approved' });
    const byAdmin = await as(admin).patch(`/api/corrections/${pending.id}`, { status: 'approved' });

    expect(byThemselves.status).toBe(403);
    expect(byAdmin.status).toBe(200);
  });

  test('the database itself refuses a direct change to a request, whoever asks', async () => {
    await request(staff, { reason: 'Second miss' });
    const [pending] = await pendingFor(admin);

    // Run as the app's own database role, pretending to be the admin: the only way in is decide_correction.
    const client = await pool.connect();
    let failure: unknown = null;
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_user');
      await client.query("SELECT set_config('app.user_id', $1, true)", [admin.id]);
      await client.query("UPDATE punch_corrections SET status = 'approved' WHERE id = $1", [pending.id]);
    } catch (error) {
      failure = error;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }

    expect((failure as { code?: string } | null)?.code).toBe('42501');
  });
});
