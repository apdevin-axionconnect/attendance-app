import { afterAll, beforeAll, expect, test } from '@jest/globals';

import { pool, withUserContext } from '../../src/db/pool.ts';
import { deleteOldSelfies } from '../../src/jobs/selfie-retention.ts';
import {
  as,
  cleanUpTestData,
  createOrganisation,
  createSite,
  describeWithDatabase,
  FAR_FROM_SITE,
  joinOrganisation,
  minutesAgo,
  punchBody,
  punchWithSelfie,
  signUp,
  type TestMembership,
  type TestUser,
  TINY_JPEG,
} from './test-client.ts';

/**
 * Exercises 3, 4 and 5: sites, clocking in and out, and what the server
 * decides about each punch. These are the rules that stop someone faking
 * their attendance, so each one has its own test.
 */
describeWithDatabase('sites and punches', () => {
  let admin: TestUser;
  let staff: TestUser;
  let unassigned: TestUser;
  let staffMembership: TestMembership;
  let siteId: string;
  let firstPunchId: string;

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    staff = await signUp('Sam Staff');
    unassigned = await signUp('Una Unassigned');
    const organisation = await createOrganisation(admin, 'Punch Test Co');
    staffMembership = await joinOrganisation(staff, organisation.invite_code);
    await joinOrganisation(unassigned, organisation.invite_code);
    siteId = await createSite(admin, [staffMembership.id]);
  });

  afterAll(cleanUpTestData);

  // ----- Sites -----

  test('staff cannot create a site', async () => {
    const response = await as(staff).post('/api/sites', { name: 'Shed', latitude: 12.9, longitude: 77.5, radius_m: 100 });

    expect(response.status).toBe(403);
  });

  test('a radius outside 20 to 5000 metres is rejected', async () => {
    const response = await as(admin).post('/api/sites', { name: 'Tiny', latitude: 12.9, longitude: 77.5, radius_m: 5 });

    expect(response.status).toBe(400);
  });

  test('an assigned member sees the site; an unassigned member does not', async () => {
    const forStaff = await as(staff).get('/api/my-sites');
    const forUnassigned = await as(unassigned).get('/api/my-sites');

    expect(forStaff.body.map((site: { id: string }) => site.id)).toEqual([siteId]);
    expect(forUnassigned.body).toEqual([]);
  });

  test('whoever creates a site is assigned to it automatically', async () => {
    const response = await as(admin).get('/api/my-sites');

    expect(response.body.map((site: { id: string }) => site.id)).toEqual([siteId]);
  });

  // ----- Selfie upload -----

  test('an upload that is not a JPEG is refused', async () => {
    const response = await as(staff).upload(
      'put',
      '/api/selfies/7d2f5c1e-0000-4000-8000-000000000001',
      Buffer.from('this is not an image'),
    );

    expect(response.status).toBe(400);
  });

  // ----- What clock_punch decides -----

  test('clocking in inside the site with a selfie is accepted', async () => {
    const response = await punchWithSelfie(staff, siteId, { type: 'in' });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('accepted');
    expect(response.body.has_selfie).toBe(true);
    firstPunchId = response.body.id;
  });

  test('sending the same punch twice stores it once', async () => {
    const body = punchBody(siteId, { type: 'break_start' });

    const first = await as(staff).post('/api/punches', body);
    const second = await as(staff).post('/api/punches', body);
    const stored = await pool.query(
      'SELECT count(*)::int AS copies FROM punches WHERE membership_id = $1 AND client_event_id = $2',
      [staffMembership.id, body.client_event_id],
    );

    expect(second.body.id).toBe(first.body.id);
    expect(stored.rows[0].copies).toBe(1);
  });

  test('a break needs no selfie and is accepted', async () => {
    const response = await as(staff).post('/api/punches', punchBody(siteId, { type: 'break_end' }));

    expect(response.body.status).toBe('accepted');
  });

  test('a punch from outside the geofence is flagged, not dropped', async () => {
    const response = await punchWithSelfie(staff, siteId, { type: 'out', position: FAR_FROM_SITE });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('flagged');
    expect(response.body.flag_reason).toBe('outside geofence');
  });

  test('a punch from a fake-GPS app is flagged', async () => {
    const response = await punchWithSelfie(staff, siteId, { isMock: true });

    expect(response.body.flag_reason).toBe('mock location');
  });

  test('a clock-in with no selfie is flagged, so the face check cannot be skipped', async () => {
    const response = await as(staff).post('/api/punches', punchBody(siteId, { type: 'in' }));

    expect(response.body.status).toBe('flagged');
    expect(response.body.flag_reason).toBe('no selfie');
  });

  test('an online punch from a phone whose clock is two hours off is flagged', async () => {
    const response = await punchWithSelfie(staff, siteId, { deviceTime: minutesAgo(120) });

    expect(response.body.flag_reason).toBe('device clock mismatch');
  });

  test('an offline punch that arrives a few minutes later is accepted and keeps the phone time', async () => {
    const tappedAt = minutesAgo(5);

    const response = await punchWithSelfie(staff, siteId, { deviceTime: tappedAt, isOffline: true });

    expect(response.body.status).toBe('accepted');
    expect(response.body.is_offline).toBe(true);
    expect(new Date(response.body.punched_at).getTime()).toBe(tappedAt.getTime());
    expect(new Date(response.body.server_time).getTime()).toBeGreaterThan(tappedAt.getTime());
  });

  test('an offline punch claiming a time two hours ago is flagged, so punches cannot be backdated', async () => {
    const response = await punchWithSelfie(staff, siteId, { deviceTime: minutesAgo(120), isOffline: true });

    expect(response.body.status).toBe('flagged');
    expect(response.body.flag_reason).toBe('synced late');
  });

  test('a punch time that is not a real time, or is absurdly old, is rejected', async () => {
    const special = await as(staff).post('/api/punches', { ...punchBody(siteId), device_time: '-infinity' });
    const ancient = await as(staff).post('/api/punches', punchBody(siteId, { deviceTime: minutesAgo(60 * 24 * 40) }));

    expect(special.status).toBe(400);
    expect(ancient.status).toBe(400);
  });

  test('a member who is not assigned to the site cannot punch there', async () => {
    const response = await as(unassigned).post('/api/punches', punchBody(siteId));

    expect(response.status).toBe(403);
  });

  test('an unknown punch type is rejected', async () => {
    const response = await as(staff).post('/api/punches', punchBody(siteId, { type: 'lunch' }));

    expect(response.status).toBe(400);
  });

  test('today lists every punch the member made, oldest first', async () => {
    const response = await as(staff).get('/api/punches/today');
    const times = response.body.map((punch: { punched_at: string }) => punch.punched_at);

    expect(response.status).toBe(200);
    expect(response.body.length).toBeGreaterThanOrEqual(8);
    expect(times).toEqual([...times].sort());
  });

  // ----- The database refuses what the API never offers -----

  test('nobody can insert a punch directly, only through clock_punch', async () => {
    const directInsert = withUserContext(staff.id, (client) =>
      client.query(
        `INSERT INTO punches (org_id, membership_id, site_id, type, client_event_id, device_time, latitude, longitude)
         VALUES ($1, $2, $3, 'in', gen_random_uuid(), now(), 0, 0)`,
        [staffMembership.org_id, staffMembership.id, siteId],
      ),
    );

    await expect(directInsert).rejects.toThrow('row-level security');
  });

  test("an admin's database role can set a review result but cannot rewrite a punch's time or place", async () => {
    const rewriteTime = withUserContext(admin.id, (client) =>
      client.query("UPDATE punches SET device_time = now() - interval '3 hours' WHERE id = $1", [firstPunchId]),
    );

    await expect(rewriteTime).rejects.toThrow('permission denied');
  });

  // ----- Selfie privacy -----

  test('the selfie opens for its owner and for an admin, and for nobody else', async () => {
    const path = `/api/punches/${firstPunchId}/selfie`;

    const forOwner = await as(staff).get(path);
    const forAdmin = await as(admin).get(path);
    const forColleague = await as(unassigned).get(path);
    const forAnonymous = await as(null).get(path);

    expect(forOwner.status).toBe(200);
    expect(forOwner.headers['content-type']).toContain('image/jpeg');
    expect(Buffer.compare(forOwner.body, TINY_JPEG)).toBe(0);
    expect(forAdmin.status).toBe(200);
    expect(forColleague.status).toBe(404);
    expect(forAnonymous.status).toBe(401);
  });

  test('selfies older than the retention period are deleted, and the punch is kept', async () => {
    await pool.query(
      `UPDATE selfies SET created_at = now() - interval '200 days'
        WHERE path = (SELECT selfie_path FROM punches WHERE id = $1)`,
      [firstPunchId],
    );

    await deleteOldSelfies();
    const selfie = await as(staff).get(`/api/punches/${firstPunchId}/selfie`);
    const punch = await pool.query('SELECT selfie_path, status FROM punches WHERE id = $1', [firstPunchId]);

    expect(selfie.status).toBe(404);
    expect(punch.rows[0]).toEqual({ selfie_path: null, status: 'accepted' });
  });
});
