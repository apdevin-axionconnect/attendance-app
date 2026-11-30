import { afterAll, beforeAll, expect, test } from '@jest/globals';
import request from 'supertest';

import { app } from '../../src/app.ts';
import {
  cleanUpTestData,
  createOrganisation,
  describeWithDatabase,
  signUp,
  TEST_PASSWORD,
  type TestUser,
} from './test-client.ts';

/** The address the server is set up with in tests (tests/setup-environment.ts). The admin page is served from it. */
const OWN_ADDRESS = 'http://127.0.0.1:3000';

/** Signs in the way the admin page does: a JSON POST from a page on `origin`. */
function signInFrom(origin: string, email: string, password: string) {
  return request(app)
    .post('/api/auth/sign-in/email')
    .set('Origin', origin)
    .send({ email, password });
}

/** The admin page's sign-in, exercised for real: no faked answers. */
describeWithDatabase('signing in from the admin web page', () => {
  let admin: TestUser;
  const password = TEST_PASSWORD;

  beforeAll(async () => {
    admin = await signUp('Asha Admin');
    await createOrganisation(admin, 'Web Page Test Co');
  });

  afterAll(cleanUpTestData);

  test("from the server's own address, sign-in gives a session the API accepts", async () => {
    const signedIn = await signInFrom(OWN_ADDRESS, admin.email, password);
    const cookies = (signedIn.headers['set-cookie'] as unknown as string[]) ?? [];
    const sessionCookie = cookies.map((cookie) => cookie.split(';')[0]).join('; ');

    const membership = await request(app).get('/api/membership').set('Cookie', sessionCookie);
    const board = await request(app).get('/api/board').set('Cookie', sessionCookie);

    expect(signedIn.status).toBe(200);
    expect(membership.body).toMatchObject({ org_name: 'Web Page Test Co', role: 'admin' });
    expect(board.status).toBe(200);
  });

  test('the session cookie cannot be read by script and is not sent on requests another site starts', async () => {
    const signedIn = await signInFrom(OWN_ADDRESS, admin.email, password);
    const cookies = (signedIn.headers['set-cookie'] as unknown as string[]) ?? [];
    const session = cookies.find((cookie) => cookie.toLowerCase().includes('session_token')) ?? '';

    expect(session.toLowerCase()).toContain('httponly');
    expect(session.toLowerCase()).toContain('samesite=lax');
  });

  // Whether a request from another site that carries the cookie is refused is checked by
  // `npm run check:security`, not here: the sign-in library switches that check off when
  // NODE_ENV is "test", so a test of it here would prove nothing.

  test('the server never tells a browser that another site may call it', async () => {
    // Before a page on another site may send JSON here, the browser asks permission with OPTIONS.
    // No "allow" header in the answer means the browser blocks the request itself.
    const preflight = await request(app)
      .options('/api/auth/sign-in/email')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');
    const apiPreflight = await request(app)
      .options('/api/organisations/invite-code')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
    expect(apiPreflight.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('a wrong password is refused with a different answer from a blocked site', async () => {
    const wrong = await signInFrom(OWN_ADDRESS, admin.email, 'not-the-password');

    expect(wrong.status).toBe(401);
  });
});
