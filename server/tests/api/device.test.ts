import { afterAll, beforeAll, expect, test } from '@jest/globals';

import {
  as,
  cleanUpTestData,
  createOrganisation,
  createSite,
  describeWithDatabase,
  joinOrganisation,
  punchBody,
  signUp,
  TINY_JPEG,
  type TestMembership,
  type TestUser,
} from './test-client.ts';

const FIRST_PHONE = 'phone-aaaa-1111';
const SECOND_PHONE = 'phone-bbbb-2222';

/** One phone per person: the first phone is remembered, another is flagged, an admin can reset it. */
describeWithDatabase('one phone per person', () => {
  let admin: TestUser;
  let manager: TestUser;
  let staff: TestUser;
  let outsider: TestUser;
  let staffMembership: TestMembership;
  let siteId: string;

  /** Clocks in or out with a selfie, the way the phone does, saying which phone it is (or not saying). */
  async function punchFrom(deviceId: string | null, type: 'in' | 'out') {
    const body = { ...punchBody(siteId, { type }), ...(deviceId ? { device_id: deviceId } : {}) };
    await as(staff).upload('put', `/api/selfies/${body.client_event_id}`, TINY_JPEG);
    return as(staff).post('/api/punches', body);
  }

  async function staffHasPhone(): Promise<boolean> {
    const members = (await as(admin).get('/api/members')).body as { id: string; has_phone: boolean }[];
    return members.find((member) => member.id === staffMembership.id)?.has_phone === true;
  }

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    manager = await signUp('Mira Manager');
    staff = await signUp('Sam Staff');
    outsider = await signUp('Olive Outsider');

    const organisation = await createOrganisation(admin, 'Phone Test Co');
    const managerMembership = await joinOrganisation(manager, organisation.invite_code);
    staffMembership = await joinOrganisation(staff, organisation.invite_code);
    await as(admin).patch(`/api/members/${managerMembership.id}`, { role: 'manager' });
    siteId = await createSite(admin, [staffMembership.id]);
    await createOrganisation(outsider, 'Other Company');
  });

  afterAll(cleanUpTestData);

  test('a punch from an older app, which names no phone, is accepted and remembers nothing', async () => {
    const punch = await punchFrom(null, 'in');

    expect(punch.status).toBe(201);
    expect(punch.body.status).toBe('accepted');
    expect(await staffHasPhone()).toBe(false);
  });

  test('the first phone a person punches from becomes theirs', async () => {
    const punch = await punchFrom(FIRST_PHONE, 'out');

    expect(punch.body.status).toBe('accepted');
    expect(await staffHasPhone()).toBe(true);
  });

  test('a punch from a different phone is saved but flagged for an admin', async () => {
    const punch = await punchFrom(SECOND_PHONE, 'in');

    expect(punch.status).toBe(201);
    expect(punch.body).toMatchObject({ status: 'flagged', flag_reason: 'different phone' });
  });

  test('their own phone still works afterwards: the other phone did not take its place', async () => {
    const punch = await punchFrom(FIRST_PHONE, 'out');

    expect(punch.body.status).toBe('accepted');
  });

  test('staff cannot reset a phone, and another organisation cannot find the member', async () => {
    const byStaff = await as(staff).post(`/api/members/${staffMembership.id}/reset-phone`);
    const byOutsider = await as(outsider).post(`/api/members/${staffMembership.id}/reset-phone`);
    const signedOut = await as(null).post(`/api/members/${staffMembership.id}/reset-phone`);

    expect(byStaff.status).toBe(403);
    expect(byOutsider.status).toBe(404);
    expect(signedOut.status).toBe(401);
    expect(await staffHasPhone()).toBe(true);
  });

  test('after a manager resets it, the next phone becomes theirs and is accepted', async () => {
    const reset = await as(manager).post(`/api/members/${staffMembership.id}/reset-phone`);
    const hadPhoneAfterReset = await staffHasPhone();

    const fromNewPhone = await punchFrom(SECOND_PHONE, 'in');
    const fromOldPhone = await punchFrom(FIRST_PHONE, 'out');

    expect(reset.status).toBe(200);
    expect(hadPhoneAfterReset).toBe(false);
    expect(fromNewPhone.body.status).toBe('accepted');
    expect(fromOldPhone.body).toMatchObject({ status: 'flagged', flag_reason: 'different phone' });
  });
});
