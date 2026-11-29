import { afterAll, beforeAll, expect, test } from '@jest/globals';

import {
  as,
  cleanUpTestData,
  createOrganisation,
  describeWithDatabase,
  joinOrganisation,
  membershipOf,
  signUp,
  type TestMembership,
  type TestUser,
} from './test-client.ts';

/**
 * Exercises 1 and 2: accounts, organisations, invite codes and roles.
 * The tests run in order and build on each other, like a person using the app.
 */
describeWithDatabase('accounts, organisations and roles', () => {
  let admin: TestUser;
  let staff: TestUser;
  let outsider: TestUser;
  let adminMembership: TestMembership;
  let staffMembership: TestMembership;

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    staff = await signUp('Sam Staff');
    outsider = await signUp('Olive Outsider');
  });

  afterAll(cleanUpTestData);

  test('a request with no session is refused', async () => {
    const response = await as(null).get('/api/me');

    expect(response.status).toBe(401);
  });

  test('signing up creates a profile with the right name', async () => {
    const response = await as(admin).get('/api/me');

    expect(response.status).toBe(200);
    expect(response.body.full_name).toBe('Asha Admin');
    expect(response.body.id).toBe(admin.id);
  });

  test('a new user belongs to no organisation', async () => {
    const response = await as(staff).get('/api/membership');

    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
  });

  test('an organisation cannot be created with an invented timezone', async () => {
    const response = await as(admin).post('/api/organisations', { name: 'Bad Zone Ltd', timezone: 'Mars/Olympus' });

    expect(response.status).toBe(400);
  });

  test('creating an organisation makes the creator its admin and gives an invite code', async () => {
    adminMembership = await createOrganisation(admin, 'Sunrise Bakery');

    expect(adminMembership.role).toBe('admin');
    expect(adminMembership.invite_code).toHaveLength(8);
  });

  test('a wrong invite code gives a clear error', async () => {
    const response = await as(staff).post('/api/organisations/join', { code: 'NOPE1234' });

    expect(response.status).toBe(404);
    expect(response.body.message).toContain("doesn't match");
  });

  test('joining with the code makes the person staff, and hides the code from them', async () => {
    const typedCode = ` ${adminMembership.invite_code?.toLowerCase()} `;
    staffMembership = await joinOrganisation(staff, typedCode);

    expect(staffMembership.role).toBe('staff');
    expect(staffMembership.org_id).toBe(adminMembership.org_id);
    expect(staffMembership.invite_code).toBeNull();
  });

  test('joining twice changes nothing', async () => {
    const response = await as(staff).post('/api/organisations/join', { code: adminMembership.invite_code });

    expect(response.status).toBe(201);
    expect((await membershipOf(staff)).id).toBe(staffMembership.id);
  });

  test('staff cannot see the member list, the admin can', async () => {
    const asStaff = await as(staff).get('/api/members');
    const asAdmin = await as(admin).get('/api/members');

    expect(asStaff.status).toBe(403);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.map((member: { full_name: string }) => member.full_name).sort()).toEqual([
      'Asha Admin',
      'Sam Staff',
    ]);
  });

  test('an admin of another organisation sees none of these members and cannot change them', async () => {
    await createOrganisation(outsider, 'Other Company');

    const members = await as(outsider).get('/api/members');
    const change = await as(outsider).patch(`/api/members/${staffMembership.id}`, { role: 'admin' });

    expect(members.body.map((member: { full_name: string }) => member.full_name)).toEqual(['Olive Outsider']);
    expect(change.status).toBe(404);
  });

  test('staff cannot change anyone', async () => {
    const response = await as(staff).patch(`/api/members/${adminMembership.id}`, { role: 'staff' });

    expect(response.status).toBe(403);
  });

  test('an admin cannot change their own role, even by writing their id in capitals', async () => {
    const plain = await as(admin).patch(`/api/members/${adminMembership.id}`, { role: 'staff' });
    const capitals = await as(admin).patch(`/api/members/${adminMembership.id.toUpperCase()}`, { role: 'staff' });

    expect(plain.status).toBe(400);
    expect(capitals.status).toBe(400);
    expect((await membershipOf(admin)).role).toBe('admin');
  });

  test('an invalid role or a malformed id is rejected without revealing database details', async () => {
    const badRole = await as(admin).patch(`/api/members/${staffMembership.id}`, { role: 'owner' });
    const badId = await as(admin).patch('/api/members/not-a-uuid', { role: 'manager' });

    expect(badRole.status).toBe(400);
    expect(badId.status).toBe(400);
    expect(badId.body).toEqual({ message: 'That id is not valid.' });
  });

  test('an admin can promote staff to manager, who can then see the member list', async () => {
    const promoted = await as(admin).patch(`/api/members/${staffMembership.id}`, { role: 'manager' });
    const members = await as(staff).get('/api/members');

    expect(promoted.status).toBe(200);
    expect(members.status).toBe(200);
  });

  test('only an admin can replace the invite code, and the old code then stops working', async () => {
    const oldCode = adminMembership.invite_code;
    const newcomer = await signUp('Nina Newcomer');

    const byManager = await as(staff).post('/api/organisations/invite-code');
    const byAdmin = await as(admin).post('/api/organisations/invite-code');
    const withOldCode = await as(newcomer).post('/api/organisations/join', { code: oldCode });
    const withNewCode = await as(newcomer).post('/api/organisations/join', { code: byAdmin.body.invite_code });

    expect(byManager.status).toBe(403);
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body.invite_code).not.toBe(oldCode);
    expect(withOldCode.status).toBe(404);
    expect(withNewCode.status).toBe(201);
    adminMembership.invite_code = byAdmin.body.invite_code;
  });

  test('a removed member loses access and cannot rejoin with the code', async () => {
    const removed = await as(admin).patch(`/api/members/${staffMembership.id}`, { status: 'removed' });
    const membership = await as(staff).get('/api/membership');
    const rejoin = await as(staff).post('/api/organisations/join', { code: adminMembership.invite_code });

    expect(removed.status).toBe(200);
    expect(membership.body).toBeNull();
    expect(rejoin.status).toBe(403);
  });

  test('an admin can restore a removed member', async () => {
    const restored = await as(admin).patch(`/api/members/${staffMembership.id}`, { status: 'active' });

    expect(restored.status).toBe(200);
    expect((await membershipOf(staff)).id).toBe(staffMembership.id);
  });
});
