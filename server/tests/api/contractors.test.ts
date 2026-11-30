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

type Contractor = { id: string; name: string; headcount_limit: number | null; headcount: number };

/** Contractor agencies: listing them, saying who comes from which, the headcount limit, and reports per contractor. */
describeWithDatabase('contractors', () => {
  let admin: TestUser;
  let manager: TestUser;
  let staff: TestUser;
  let secondStaff: TestUser;
  let outsider: TestUser;
  let staffMembership: TestMembership;
  let secondStaffMembership: TestMembership;
  let agency: Contractor;
  let thisMonth: string;

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    manager = await signUp('Mira Manager');
    staff = await signUp('Sam Staff');
    secondStaff = await signUp('Tara Temp');
    outsider = await signUp('Olive Outsider');

    const organisation = await createOrganisation(admin, 'Contractor Test Co');
    const managerMembership = await joinOrganisation(manager, organisation.invite_code);
    staffMembership = await joinOrganisation(staff, organisation.invite_code);
    secondStaffMembership = await joinOrganisation(secondStaff, organisation.invite_code);
    await as(admin).patch(`/api/members/${managerMembership.id}`, { role: 'manager' });
    await createOrganisation(outsider, 'Other Company');

    const result = await pool.query<{ month: string }>("SELECT to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month");
    thisMonth = result.rows[0].month;
  });

  afterAll(cleanUpTestData);

  test('staff cannot see or add contractors; a name is required and cannot be used twice', async () => {
    const byStaff = await as(staff).post('/api/contractors', { name: 'BuildRight' });
    const listByStaff = await as(staff).get('/api/contractors');
    const noName = await as(manager).post('/api/contractors', { name: '' });
    const badLimit = await as(manager).post('/api/contractors', { name: 'BuildRight', headcount_limit: 0 });
    const created = await as(manager).post('/api/contractors', { name: 'BuildRight', headcount_limit: 1 });
    const duplicate = await as(admin).post('/api/contractors', { name: 'BuildRight' });
    agency = created.body;

    expect(byStaff.status).toBe(403);
    expect(listByStaff.status).toBe(403);
    expect(noName.status).toBe(400);
    expect(badLimit.status).toBe(400);
    expect(created.status).toBe(201);
    expect(agency).toMatchObject({ name: 'BuildRight', headcount_limit: 1, headcount: 0 });
    expect(duplicate.status).toBe(409);
  });

  test("a member can be marked as a contractor's person, and the headcount goes up", async () => {
    const added = await as(manager).put(`/api/contractors/${agency.id}/members/${staffMembership.id}`);
    const listed: Contractor[] = (await as(admin).get('/api/contractors')).body;
    const detail = await as(admin).get(`/api/contractors/${agency.id}`);
    const staffLine = detail.body.members.find((member: { membership_id: string }) => member.membership_id === staffMembership.id);
    const otherLine = detail.body.members.find((member: { membership_id: string }) => member.membership_id === secondStaffMembership.id);

    expect(added.status).toBe(200);
    expect(listed[0].headcount).toBe(1);
    expect(staffLine.is_assigned).toBe(true);
    expect(otherLine.is_assigned).toBe(false);
  });

  test('a contractor at its headcount limit takes nobody else until someone is taken off', async () => {
    const overLimit = await as(admin).put(`/api/contractors/${agency.id}/members/${secondStaffMembership.id}`);
    // Adding the person who is already counted is not "one more".
    const sameAgain = await as(admin).put(`/api/contractors/${agency.id}/members/${staffMembership.id}`);

    await as(admin).delete(`/api/contractors/${agency.id}/members/${staffMembership.id}`);
    const afterRoom = await as(admin).put(`/api/contractors/${agency.id}/members/${secondStaffMembership.id}`);

    expect(overLimit.status).toBe(409);
    expect(sameAgain.status).toBe(200);
    expect(afterRoom.status).toBe(200);
  });

  test('the report can be narrowed to one contractor, and names the contractor on each line', async () => {
    const all = await as(admin).get(`/api/reports/monthly?month=${thisMonth}`);
    const onlyAgency = await as(admin).get(`/api/reports/monthly?month=${thisMonth}&contractor_id=${agency.id}`);
    const badId = await as(admin).get(`/api/reports/monthly?month=${thisMonth}&contractor_id=nope`);

    expect(all.body).toHaveLength(4);
    expect(onlyAgency.body).toHaveLength(1);
    expect(onlyAgency.body[0]).toMatchObject({ membership_id: secondStaffMembership.id, contractor_name: 'BuildRight' });
    expect(all.body.find((row: { membership_id: string }) => row.membership_id === staffMembership.id).contractor_name).toBeNull();
    expect(badId.status).toBe(400);
  });

  test("another organisation cannot see, use or remove this organisation's contractor", async () => {
    const listed = await as(outsider).get('/api/contractors');
    const detail = await as(outsider).get(`/api/contractors/${agency.id}`);
    const removed = await as(outsider).delete(`/api/contractors/${agency.id}`);
    const outsiderMembership = await pool.query('SELECT id FROM memberships WHERE user_id = $1', [outsider.id]);
    const useForOwnMember = await as(outsider).put(`/api/contractors/${agency.id}/members/${outsiderMembership.rows[0].id}`);
    const reachIn = await as(outsider).put(`/api/contractors/${agency.id}/members/${staffMembership.id}`);

    expect(listed.body).toEqual([]);
    expect(detail.status).toBe(404);
    expect(removed.status).toBe(404);
    expect(useForOwnMember.status).toBe(404);
    expect(reachIn.status).toBe(404);
  });

  test("the database refuses a direct change to a member's contractor: only the checked function may do it", async () => {
    const client = await pool.connect();
    let failure: unknown = null;
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_user');
      await client.query("SELECT set_config('app.user_id', $1, true)", [admin.id]);
      await client.query('UPDATE memberships SET contractor_id = $1 WHERE id = $2', [agency.id, staffMembership.id]);
    } catch (error) {
      failure = error;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }

    expect((failure as { code?: string } | null)?.code).toBe('42501');
  });

  test('removing a contractor keeps its people in the organisation, as its own employees', async () => {
    const removed = await as(admin).delete(`/api/contractors/${agency.id}`);
    const member = await pool.query('SELECT status, contractor_id FROM memberships WHERE id = $1', [secondStaffMembership.id]);

    expect(removed.status).toBe(200);
    expect(member.rows[0]).toEqual({ status: 'active', contractor_id: null });
    expect((await as(admin).get('/api/contractors')).body).toEqual([]);
  });
});
