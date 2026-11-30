/**
 * Helpers shared by the API tests.
 *
 * The API tests call the real application (src/app.ts) in this process and
 * let it talk to a real Postgres database, because the most important rules
 * of this system (row-level security, clock_punch, the roll-up) live in the
 * database and can only be tested there.
 *
 * They need TEST_DATABASE_URL. Without it every API test is skipped.
 * Everything a test creates is remembered here and deleted afterwards by
 * its exact id, so nothing else in the database is ever touched.
 */
import { randomUUID } from 'node:crypto';

import { describe, expect } from '@jest/globals';
import request, { type Response } from 'supertest';

import { app } from '../../src/app.ts';
import { pool } from '../../src/db/pool.ts';

/** The app's own address scheme. Better Auth only accepts sign-ups from origins it trusts. */
const TRUSTED_ORIGIN = 'attendance://';
/** The password every test account is created with. */
export const TEST_PASSWORD = 'correct-horse-battery';

/** Use instead of describe() for tests that need the database. */
export const describeWithDatabase = process.env.TEST_DATABASE_URL ? describe : describe.skip;

export type TestUser = {
  id: string;
  email: string;
  name: string;
  /** The session cookie to send with requests made as this user. */
  cookie: string;
};

const createdUserIds: string[] = [];
const createdOrganisationIds: string[] = [];

/** Signs up a brand-new user and returns their session. */
export async function signUp(name: string): Promise<TestUser> {
  const email = `test-${randomUUID()}@apitest.example`;
  const response = await request(app)
    .post('/api/auth/sign-up/email')
    .set('Origin', TRUSTED_ORIGIN)
    .send({ name, email, password: TEST_PASSWORD });

  expect(response.status).toBe(200);
  createdUserIds.push(response.body.user.id);
  return { id: response.body.user.id, email, name, cookie: readSessionCookie(response) };
}

/** Keeps only the "name=value" part of each cookie the server set. */
function readSessionCookie(response: Response): string {
  const setCookieHeader = response.headers['set-cookie'] as unknown as string[] | undefined;
  return (setCookieHeader ?? []).map((cookie) => cookie.split(';')[0]).join('; ');
}

/** Makes requests as the given user, or as nobody when no user is passed. */
export function as(user: TestUser | null) {
  const cookie = user?.cookie ?? '';
  return {
    get: (path: string) => request(app).get(path).set('Cookie', cookie),
    post: (path: string, body?: object) => request(app).post(path).set('Cookie', cookie).send(body),
    put: (path: string, body?: object) => request(app).put(path).set('Cookie', cookie).send(body),
    patch: (path: string, body?: object) => request(app).patch(path).set('Cookie', cookie).send(body),
    delete: (path: string, body?: object) => request(app).delete(path).set('Cookie', cookie).send(body),
    /** Sends raw bytes as an image, the way the phone uploads a selfie. */
    upload: (method: 'put' | 'post', path: string, bytes: Buffer) =>
      request(app)[method](path).set('Cookie', cookie).set('Content-Type', 'image/jpeg').send(bytes),
  };
}

export type TestMembership = {
  id: string;
  org_id: string;
  role: string;
  invite_code: string | null;
};

/** The user's current membership, as the app would load it. */
export async function membershipOf(user: TestUser): Promise<TestMembership> {
  const response = await as(user).get('/api/membership');
  expect(response.status).toBe(200);
  expect(response.body).not.toBeNull();
  return response.body;
}

/** Creates an organisation with the user as its admin. */
export async function createOrganisation(
  admin: TestUser,
  name: string,
  timezone = 'Asia/Kolkata',
): Promise<TestMembership> {
  const response = await as(admin).post('/api/organisations', { name, timezone });
  expect(response.status).toBe(201);

  const membership = await membershipOf(admin);
  createdOrganisationIds.push(membership.org_id);
  return membership;
}

/** Joins the user to an organisation as staff, using its invite code. */
export async function joinOrganisation(user: TestUser, inviteCode: string | null): Promise<TestMembership> {
  const response = await as(user).post('/api/organisations/join', { code: inviteCode });
  expect(response.status).toBe(201);
  return membershipOf(user);
}

/** A site centred on a fixed point in Bengaluru with a 100 m radius. */
export const SITE_CENTRE = { latitude: 12.9716, longitude: 77.5946 };
/** About 1.1 km north of the centre: well outside the radius. */
export const FAR_FROM_SITE = { latitude: 12.9816, longitude: 77.5946 };

/** Creates a site and assigns the given members to it. Returns the site id. */
export async function createSite(admin: TestUser, memberIds: string[]): Promise<string> {
  const response = await as(admin).post('/api/sites', { name: 'Main Shop', ...SITE_CENTRE, radius_m: 100 });
  expect(response.status).toBe(201);

  for (const memberId of memberIds) {
    const assigned = await as(admin).put(`/api/sites/${response.body.id}/members/${memberId}`);
    expect(assigned.status).toBe(200);
  }
  return response.body.id;
}

/** The smallest thing that passes as a JPEG: the right first bytes. */
export const TINY_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);

type PunchOptions = {
  type?: string;
  position?: { latitude: number; longitude: number };
  deviceTime?: Date;
  isOffline?: boolean;
  isMock?: boolean;
  clientEventId?: string;
};

/** The JSON body of a punch, standing at the site centre right now unless told otherwise. */
export function punchBody(siteId: string, options: PunchOptions = {}) {
  return {
    site_id: siteId,
    type: options.type ?? 'in',
    client_event_id: options.clientEventId ?? randomUUID(),
    device_time: (options.deviceTime ?? new Date()).toISOString(),
    ...(options.position ?? SITE_CENTRE),
    accuracy_m: 8,
    is_mock: options.isMock ?? false,
    is_offline: options.isOffline ?? false,
  };
}

/** Uploads a selfie and then punches, the way the phone does for clock-in and clock-out. */
export async function punchWithSelfie(user: TestUser, siteId: string, options: PunchOptions = {}): Promise<Response> {
  const body = punchBody(siteId, options);
  const uploaded = await as(user).upload('put', `/api/selfies/${body.client_event_id}`, TINY_JPEG);
  expect(uploaded.status).toBe(201);
  return as(user).post('/api/punches', body);
}

/** A moment the given number of minutes before now. */
export function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60 * 1000);
}

/** Deletes everything the tests in this file created, then closes the database connection. */
export async function cleanUpTestData(): Promise<void> {
  // Organisations first: deleting one removes its members, sites, punches and so on.
  await pool.query('DELETE FROM organisations WHERE id = ANY($1::uuid[])', [createdOrganisationIds]);
  await pool.query('DELETE FROM "user" WHERE id = ANY($1::uuid[])', [createdUserIds]);
  await pool.end();
}
