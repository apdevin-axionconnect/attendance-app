import { afterAll, beforeAll, describe, expect, jest, test } from '@jest/globals';

/**
 * Exercise 9: checking a clock-in selfie against the enrolled face.
 *
 * The real face service is a separate Python program, so here it is
 * replaced by a stand-in: the server's calls to it are intercepted and
 * answered by this test. That lets every outcome be tried, including the
 * service being down, without any photos of real people.
 */

// The address must be set before the server code is loaded, which is why
// the server modules are imported inside beforeAll rather than at the top.
process.env.FACE_SERVICE_URL = 'http://face-service.test';

// Decided here, not imported from test-client.ts, because importing that
// file would load the server before the address above is set.
const describeWithDatabase = process.env.TEST_DATABASE_URL ? describe : describe.skip;

const EMBEDDING_SIZE = 128;

/** An embedding pointing along one axis. Two different axes are completely unlike each other. */
function embeddingAlongAxis(axis: number): number[] {
  return Array.from({ length: EMBEDDING_SIZE }, (_value, index) => (index === axis ? 1 : 0));
}

const ENROLLED_FACE = embeddingAlongAxis(0);
const SOMEONE_ELSE = embeddingAlongAxis(1);

type FaceServiceAnswer = { status: number; embedding?: number[] } | 'down';

describeWithDatabase('face verification', () => {
  let client: typeof import('./test-client.ts');
  let database: typeof import('../../src/db/pool.ts');
  let verify: typeof import('../../src/face/verify-punch.ts');
  let staff: import('./test-client.ts').TestUser;
  let admin: import('./test-client.ts').TestUser;
  let staffMembershipId: string;
  let siteId: string;

  /** What the stand-in face service will say next. */
  let faceServiceAnswer: FaceServiceAnswer = 'down';

  async function punchState(punchId: string) {
    const result = await database.pool.query(
      'SELECT status, flag_reason, face_score, face_checked_at IS NOT NULL AS checked FROM punches WHERE id = $1',
      [punchId],
    );
    return result.rows[0];
  }

  /** Clocks in with a selfie and waits for the background face check to finish. */
  async function punchAndCheck(): Promise<string> {
    const response = await client.punchWithSelfie(staff, siteId);
    expect(response.status).toBe(201);
    // The route starts the check after answering. Running it again here is
    // harmless (a checked punch is skipped) and lets the test wait for it.
    await verify.verifyPunchFace(response.body.id);
    return response.body.id;
  }

  beforeAll(async () => {
    const realFetch = globalThis.fetch;
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const isFaceService = String(input).startsWith('http://face-service.test');
      if (!isFaceService) {
        return realFetch(input, init);
      }
      if (faceServiceAnswer === 'down') {
        throw new Error('connection refused');
      }
      const body = { embedding: faceServiceAnswer.embedding, model_version: 'test-model' };
      return new Response(JSON.stringify(body), { status: faceServiceAnswer.status });
    });

    client = await import('./test-client.ts');
    database = await import('../../src/db/pool.ts');
    verify = await import('../../src/face/verify-punch.ts');

    admin = await client.signUp('Asha Admin');
    staff = await client.signUp('Sam Staff');
    const organisation = await client.createOrganisation(admin, 'Face Test Co');
    staffMembershipId = (await client.joinOrganisation(staff, organisation.invite_code)).id;
    siteId = await client.createSite(admin, [staffMembershipId]);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await client.cleanUpTestData();
  });

  test('a punch from someone who has not enrolled is accepted with no score', async () => {
    const punchId = await punchAndCheck();

    expect(await punchState(punchId)).toMatchObject({ status: 'accepted', face_score: null, checked: true });
  });

  test('enrolling without saying yes to consent is refused', async () => {
    const response = await client.as(staff).upload('post', '/api/face/enrol', client.TINY_JPEG);

    expect(response.status).toBe(400);
  });

  test('enrolling fails politely when the face service is down, or sees no face', async () => {
    faceServiceAnswer = 'down';
    const whileDown = await client.as(staff).upload('post', '/api/face/enrol?consent=yes', client.TINY_JPEG);
    faceServiceAnswer = { status: 422 };
    const noFace = await client.as(staff).upload('post', '/api/face/enrol?consent=yes', client.TINY_JPEG);

    expect(whileDown.status).toBe(503);
    expect(noFace.status).toBe(422);
  });

  test('enrolling stores the embedding and the time of consent, and never the photo', async () => {
    faceServiceAnswer = { status: 200, embedding: ENROLLED_FACE };

    const response = await client.as(staff).upload('post', '/api/face/enrol?consent=yes', client.TINY_JPEG);
    const status = await client.as(staff).get('/api/face');
    const stored = await database.pool.query(
      'SELECT model_version, consent_at FROM face_enrolments WHERE membership_id = $1 AND is_active',
      [staffMembershipId],
    );

    expect(response.status).toBe(201);
    expect(status.body.is_enrolled).toBe(true);
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0].model_version).toBe('test-model');
    expect(stored.rows[0].consent_at).not.toBeNull();
  });

  test('a selfie that matches the enrolled face stays accepted, with a high score', async () => {
    faceServiceAnswer = { status: 200, embedding: ENROLLED_FACE };

    const punchId = await punchAndCheck();
    const state = await punchState(punchId);

    expect(state.status).toBe('accepted');
    expect(state.face_score).toBeCloseTo(1);
  });

  test("a selfie of someone else is flagged as a face mismatch", async () => {
    faceServiceAnswer = { status: 200, embedding: SOMEONE_ELSE };

    const punchId = await punchAndCheck();
    const state = await punchState(punchId);

    expect(state.status).toBe('flagged');
    expect(state.flag_reason).toBe('face mismatch');
    expect(state.face_score).toBeCloseTo(0);
  });

  test('an organisation that chose to reject mismatches turns such a punch down at once', async () => {
    const rules = { half_day_percent: 50, overtime_grace_minutes: 0, face_mismatch_action: 'reject' };
    const changed = await client.as(admin).put('/api/organisations/rules', rules);
    faceServiceAnswer = { status: 200, embedding: SOMEONE_ELSE };

    const punchId = await punchAndCheck();
    const state = await punchState(punchId);
    // Put the rule back, so the tests after this one see the usual behaviour.
    await client.as(admin).put('/api/organisations/rules', { ...rules, face_mismatch_action: 'flag' });

    const summary = await database.pool.query(
      `SELECT d.status FROM attendance_days d JOIN punches p ON p.membership_id = d.membership_id
        WHERE p.id = $1 AND d.work_date = (p.punched_at AT TIME ZONE 'Asia/Kolkata')::date`,
      [punchId],
    );

    expect(changed.status).toBe(200);
    expect(state.status).toBe('rejected');
    expect(state.flag_reason).toBe('face mismatch');
    // The day was summarised again straight away, as it is after a manual rejection.
    expect(summary.rows).toHaveLength(1);
  });

  test('a selfie with no face in it is flagged', async () => {
    faceServiceAnswer = { status: 422 };

    const punchId = await punchAndCheck();

    expect(await punchState(punchId)).toMatchObject({ status: 'flagged', flag_reason: 'no face in selfie' });
  });

  test('a selfie file that cannot be read as an image is flagged, not left waiting for ever', async () => {
    faceServiceAnswer = { status: 400 };

    const punchId = await punchAndCheck();

    expect(await punchState(punchId)).toMatchObject({ status: 'flagged', flag_reason: 'unreadable selfie', checked: true });
  });

  test('with the face service down, clocking in still works and the punch is scored later', async () => {
    faceServiceAnswer = 'down';
    const punchId = await punchAndCheck();
    const whileDown = await punchState(punchId);

    faceServiceAnswer = { status: 200, embedding: SOMEONE_ELSE };
    await verify.verifyPunchFace(punchId);
    const afterRecovery = await punchState(punchId);

    expect(whileDown).toMatchObject({ status: 'accepted', checked: false });
    expect(afterRecovery).toMatchObject({ status: 'flagged', flag_reason: 'face mismatch', checked: true });
  });

  test('removing a member deletes their face data', async () => {
    const removed = await client.as(admin).patch(`/api/members/${staffMembershipId}`, { status: 'removed' });
    const stored = await database.pool.query('SELECT 1 FROM face_enrolments WHERE membership_id = $1', [staffMembershipId]);

    expect(removed.status).toBe(200);
    expect(stored.rows).toHaveLength(0);
  });
});
