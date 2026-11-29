import { afterAll, beforeAll, expect, test } from '@jest/globals';
import request from 'supertest';

import { app } from '../../src/app.ts';
import { as, cleanUpTestData, describeWithDatabase, signUp, type TestUser } from './test-client.ts';

/** Every route that needs a signed-in user. A new route should be added here. */
const PROTECTED_ROUTES: ['get' | 'post' | 'put' | 'patch' | 'delete', string][] = [
  ['get', '/api/me'],
  ['get', '/api/membership'],
  ['post', '/api/organisations'],
  ['post', '/api/organisations/join'],
  ['post', '/api/organisations/invite-code'],
  ['get', '/api/members'],
  ['patch', '/api/members/00000000-0000-4000-8000-000000000000'],
  ['get', '/api/sites'],
  ['get', '/api/my-sites'],
  ['post', '/api/sites'],
  ['get', '/api/sites/00000000-0000-4000-8000-000000000000'],
  ['put', '/api/sites/00000000-0000-4000-8000-000000000000/members/00000000-0000-4000-8000-000000000000'],
  ['delete', '/api/sites/00000000-0000-4000-8000-000000000000/members/00000000-0000-4000-8000-000000000000'],
  ['put', '/api/selfies/00000000-0000-4000-8000-000000000000'],
  ['post', '/api/punches'],
  ['get', '/api/punches/today'],
  ['get', '/api/punches/flagged'],
  ['get', '/api/punches/00000000-0000-4000-8000-000000000000/selfie'],
  ['patch', '/api/punches/00000000-0000-4000-8000-000000000000/review'],
  ['get', '/api/board'],
  ['get', '/api/members/00000000-0000-4000-8000-000000000000/punches'],
  ['get', '/api/shifts'],
  ['post', '/api/shifts'],
  ['get', '/api/shifts/00000000-0000-4000-8000-000000000000'],
  ['put', '/api/shifts/00000000-0000-4000-8000-000000000000/members/00000000-0000-4000-8000-000000000000'],
  ['delete', '/api/shifts/00000000-0000-4000-8000-000000000000/members/00000000-0000-4000-8000-000000000000'],
  ['get', '/api/reports/monthly?month=2026-01'],
  ['post', '/api/reports/refresh?month=2026-01'],
  ['post', '/api/leave'],
  ['get', '/api/leave/mine'],
  ['get', '/api/leave/pending'],
  ['patch', '/api/leave/00000000-0000-4000-8000-000000000000'],
  ['put', '/api/push-token'],
  ['delete', '/api/push-token'],
  ['get', '/api/face'],
  ['post', '/api/face/enrol?consent=yes'],
  ['delete', '/api/face'],
];

/** How the server behaves when it is sent something wrong, hostile or excessive. */
describeWithDatabase('hardening', () => {
  let user: TestUser;

  beforeAll(async () => {
    user = await signUp('Hana Hardening');
  });

  afterAll(cleanUpTestData);

  test.each(PROTECTED_ROUTES)('%s %s is refused without a session', async (method, path) => {
    const response = await request(app)[method](path);

    expect(response.status).toBe(401);
  });

  test('a session cookie that was made up is refused', async () => {
    const response = await request(app).get('/api/me').set('Cookie', 'better-auth.session_token=invented.value');

    expect(response.status).toBe(401);
  });

  test('a request body that is not valid JSON gets a 400, not a server error', async () => {
    const response = await request(app)
      .post('/api/organisations')
      .set('Cookie', user.cookie)
      .set('Content-Type', 'application/json')
      .send('{"name": "Unfinished');

    expect(response.status).toBe(400);
  });

  test('a selfie over the size limit gets a 413, not a server error', async () => {
    const twoMegabytes = Buffer.alloc(2 * 1024 * 1024, 0xff);

    const response = await as(user).upload('put', '/api/selfies/00000000-0000-4000-8000-000000000001', twoMegabytes);

    expect(response.status).toBe(413);
  });

  test('an unknown address gets a 404', async () => {
    const response = await as(user).get('/api/does-not-exist');

    expect(response.status).toBe(404);
  });

  test('a user with no organisation is told so, rather than seeing an empty list', async () => {
    const response = await as(user).get('/api/my-sites');

    expect(response.status).toBe(403);
    expect(response.body.message).toContain('organisation');
  });

  test('guessing invite codes is cut off after ten tries', async () => {
    const statuses: number[] = [];
    for (let attempt = 1; attempt <= 11; attempt += 1) {
      const response = await as(user).post('/api/organisations/join', { code: `GUESS${attempt}` });
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 10).every((status) => status === 404)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
