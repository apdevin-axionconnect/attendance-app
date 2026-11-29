import { afterAll, beforeAll, expect, test } from '@jest/globals';

import { pool } from '../../src/db/pool.ts';
import {
  as,
  cleanUpTestData,
  createOrganisation,
  describeWithDatabase,
  joinOrganisation,
  signUp,
  type TestMembership,
  type TestUser,
} from './test-client.ts';

const HOURS_PER_DAY = 24;
/** The local hour the test organisation should be at: early morning, just after midnight. */
const TARGET_LOCAL_HOUR = 2;

/**
 * Picks a timezone in which it is about 02:00 right now, whatever time the
 * test runs. That makes "yesterday evening" a few hours ago, which is the
 * situation a night-shift worker is in.
 *
 * The zone names look backwards on purpose: in the IANA database
 * "Etc/GMT-5" means five hours AHEAD of UTC.
 */
function timezoneWhereItIsEarlyMorning(): string {
  const utcHour = new Date().getUTCHours();
  const hoursAhead = (TARGET_LOCAL_HOUR - utcHour + HOURS_PER_DAY) % HOURS_PER_DAY;
  if (hoursAhead === 0) {
    return 'Etc/GMT';
  }
  // The database knows zones up to 14 hours ahead; further than that is the same as some hours behind.
  return hoursAhead <= 14 ? `Etc/GMT-${hoursAhead}` : `Etc/GMT+${HOURS_PER_DAY - hoursAhead}`;
}

/**
 * Night shifts: a session that started yesterday evening and is still open
 * after midnight. The app must keep showing that person as clocked in.
 */
describeWithDatabase('working across midnight', () => {
  let admin: TestUser;
  let nightWorker: TestUser;
  let finishedYesterday: TestUser;
  let nightWorkerMembership: TestMembership;
  let finishedMembership: TestMembership;
  let orgId: string;

  /** Stores a punch as if the phone had been offline, so its time is exactly the one given. */
  async function insertPunch(membershipId: string, siteId: string, type: string, hoursAgo: number) {
    await pool.query(
      `INSERT INTO punches (org_id, membership_id, site_id, type, client_event_id, device_time,
                            latitude, longitude, is_offline)
       VALUES ($1, $2, $3, $4, gen_random_uuid(), now() - make_interval(hours => $5), 0, 0, true)`,
      [orgId, membershipId, siteId, type, hoursAgo],
    );
  }

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    nightWorker = await signUp('Nadia Night');
    finishedYesterday = await signUp('Dev Dayshift');

    const adminMembership = await createOrganisation(admin, 'Night Test Co', timezoneWhereItIsEarlyMorning());
    orgId = adminMembership.org_id;

    nightWorkerMembership = await joinOrganisation(nightWorker, adminMembership.invite_code);
    finishedMembership = await joinOrganisation(finishedYesterday, adminMembership.invite_code);

    const site = await as(admin).post('/api/sites', { name: 'Depot', latitude: 0, longitude: 0, radius_m: 100 });
    expect(site.status).toBe(201);

    // Nadia clocked in 4 hours ago (about 22:00 yesterday) and is still working.
    await insertPunch(nightWorkerMembership.id, site.body.id, 'in', 4);
    // Dev clocked in 12 hours ago and out 5 hours ago (both yesterday).
    await insertPunch(finishedMembership.id, site.body.id, 'in', 12);
    await insertPunch(finishedMembership.id, site.body.id, 'out', 5);
  });

  afterAll(cleanUpTestData);

  test("someone still clocked in from last night gets that session in today's list", async () => {
    const response = await as(nightWorker).get('/api/punches/today');

    expect(response.status).toBe(200);
    expect(response.body.map((punch: { type: string }) => punch.type)).toEqual(['in']);
  });

  test("someone who clocked out yesterday starts today with an empty list", async () => {
    const response = await as(finishedYesterday).get('/api/punches/today');

    expect(response.body).toEqual([]);
  });

  test('the board shows the night worker as in and the day worker as not arrived', async () => {
    const response = await as(admin).get('/api/board');
    const stateOf = (membershipId: string) =>
      response.body.find((entry: { membership_id: string }) => entry.membership_id === membershipId).state;

    expect(stateOf(nightWorkerMembership.id)).toBe('in');
    expect(stateOf(finishedMembership.id)).toBe('not_arrived');
  });
});
