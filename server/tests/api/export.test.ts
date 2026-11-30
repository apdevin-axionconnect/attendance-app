import { afterAll, beforeAll, expect, test } from '@jest/globals';
import request from 'supertest';

import { app } from '../../src/app.ts';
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

/** Asks for timesheets the way a payroll system would: with a key, no session. */
function exportWith(key: string | null, query = 'from=2026-11-02&to=2026-11-08') {
  const call = request(app).get(`/api/v1/timesheets?${query}`);
  return key === null ? call : call.set('Authorization', `Bearer ${key}`);
}

/** The keyed timesheet export for payroll and HR systems. */
describeWithDatabase('timesheet export with a key', () => {
  let admin: TestUser;
  let manager: TestUser;
  let staff: TestUser;
  let outsider: TestUser;
  let staffMembership: TestMembership;
  let key: string;
  let keyId: string;

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    manager = await signUp('Mira Manager');
    staff = await signUp('Sam Staff');
    outsider = await signUp('Olive Outsider');

    const organisation = await createOrganisation(admin, 'Export Test Co');
    const managerMembership = await joinOrganisation(manager, organisation.invite_code);
    staffMembership = await joinOrganisation(staff, organisation.invite_code);
    await as(admin).patch(`/api/members/${managerMembership.id}`, { role: 'manager' });
    await createOrganisation(outsider, 'Other Company');

    // One closed day for staff in this organisation, and one for the other organisation's admin.
    await pool.query(
      `INSERT INTO attendance_days (membership_id, work_date, org_id, worked_minutes, overtime_minutes, status)
       SELECT id, '2026-11-03', org_id, 480, 30, 'present' FROM memberships WHERE id = $1`,
      [staffMembership.id],
    );
    await pool.query(
      `INSERT INTO attendance_days (membership_id, work_date, org_id, worked_minutes, status)
       SELECT id, '2026-11-03', org_id, 999, 'present' FROM memberships WHERE user_id = $1`,
      [outsider.id],
    );
  });

  afterAll(cleanUpTestData);

  test('only an admin can create, list or switch off keys', async () => {
    const byManager = await as(manager).post('/api/export-keys', { name: 'Payroll' });
    const byStaff = await as(staff).get('/api/export-keys');
    const signedOut = await as(null).post('/api/export-keys', { name: 'Payroll' });
    const noName = await as(admin).post('/api/export-keys', { name: '' });

    expect(byManager.status).toBe(403);
    expect(byStaff.status).toBe(403);
    expect(signedOut.status).toBe(401);
    expect(noName.status).toBe(400);
  });

  test('a new key is shown once; afterwards only its name and last four characters are listed', async () => {
    const created = await as(admin).post('/api/export-keys', { name: 'Payroll' });
    key = created.body.key;
    keyId = created.body.id;

    const listed = await as(admin).get('/api/export-keys');
    const stored = await pool.query('SELECT key_hash FROM api_keys WHERE id = $1', [keyId]);

    expect(created.status).toBe(201);
    expect(key.startsWith('att_')).toBe(true);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0]).toMatchObject({ name: 'Payroll', key_ending: key.slice(-4) });
    expect(JSON.stringify(listed.body)).not.toContain(key);
    // The database holds a fingerprint, never the key.
    expect(stored.rows[0].key_hash).not.toContain(key.slice(4));
  });

  test('without a key, or with a wrong one, nothing is returned', async () => {
    const noKey = await exportWith(null);
    const wrongKey = await exportWith('att_0000000000000000000000000000000000000000000000ff');
    const sessionInsteadOfKey = await as(admin).get('/api/v1/timesheets?from=2026-11-02&to=2026-11-08');

    expect(noKey.status).toBe(401);
    expect(wrongKey.status).toBe(401);
    expect(sessionInsteadOfKey.status).toBe(401);
  });

  test("the key returns its own organisation's closed days and nobody else's", async () => {
    const response = await exportWith(key);

    expect(response.status).toBe(200);
    expect(response.body.days).toEqual([
      expect.objectContaining({
        member_id: staffMembership.id,
        full_name: 'Sam Staff',
        work_date: '2026-11-03',
        status: 'present',
        worked_minutes: 480,
        overtime_minutes: 30,
      }),
    ]);
    expect(JSON.stringify(response.body)).not.toContain('999');
  });

  test('the period must be written properly, in order, and no longer than 92 days', async () => {
    expect((await exportWith(key, 'from=2026-11-08&to=2026-11-02')).status).toBe(400);
    expect((await exportWith(key, 'from=2026-01-01&to=2026-12-31')).status).toBe(400);
    expect((await exportWith(key, 'from=November&to=2026-11-08')).status).toBe(400);
    expect((await exportWith(key, 'to=2026-11-08')).status).toBe(400);
  });

  test("another organisation's admin cannot switch this key off", async () => {
    const byOutsider = await as(outsider).delete(`/api/export-keys/${keyId}`);

    expect(byOutsider.status).toBe(404);
    expect((await exportWith(key)).status).toBe(200);
  });

  test('a key that is switched off stops working at once and is no longer listed', async () => {
    const revoked = await as(admin).delete(`/api/export-keys/${keyId}`);
    const after = await exportWith(key);
    const listed = await as(admin).get('/api/export-keys');

    expect(revoked.status).toBe(200);
    expect(after.status).toBe(401);
    expect(listed.body).toEqual([]);
  });

  test('an organisation cannot pile up keys', async () => {
    for (let count = 0; count < 5; count += 1) {
      expect((await as(admin).post('/api/export-keys', { name: `Key ${count}` })).status).toBe(201);
    }

    expect((await as(admin).post('/api/export-keys', { name: 'One too many' })).status).toBe(400);
  });
});
