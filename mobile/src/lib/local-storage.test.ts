/**
 * Tests for what the app keeps in the phone's SQLite database: the offline
 * punch queue, the saved server answers, and the upgrade steps between app
 * versions.
 *
 * The phone's SQLite library is replaced by Node's own built-in SQLite, so
 * the real SQL in the app runs here against a real (in-memory) database.
 * Only the thin layer between them is a stand-in.
 */

// The rest of the test suite uses an in-memory stand-in for the cache (see
// jest.setup.ts). This file tests the real one.
jest.unmock('@/lib/local-cache');

jest.mock('expo-sqlite', () => {
  const { DatabaseSync } = jest.requireActual('node:sqlite');
  // One in-memory database per file name. They are kept on globalThis so
  // that they survive an "app restart" in a test, which reloads every
  // module including this stand-in, just as a file on the phone survives.
  const holder = globalThis as { mockPhoneDatabases?: Map<string, InstanceType<typeof DatabaseSync>> };
  holder.mockPhoneDatabases ??= new Map();
  const mockDatabases = holder.mockPhoneDatabases;

  function rawDatabase(name: string) {
    if (!mockDatabases.has(name)) {
      mockDatabases.set(name, new DatabaseSync(':memory:'));
    }
    return mockDatabases.get(name);
  }

  return {
    /** For tests: direct access, to prepare a database or inspect it. */
    rawDatabaseForTests: rawDatabase,
    forgetAllDatabasesForTests: () => mockDatabases.clear(),

    openDatabaseAsync: async (name: string) => {
      const database = rawDatabase(name);
      return {
        execAsync: async (sql: string) => {
          database.exec(sql);
        },
        runAsync: async (sql: string, params: unknown[] = []) => {
          database.prepare(sql).run(...params);
        },
        getAllAsync: async (sql: string, params: unknown[] = []) => database.prepare(sql).all(...params),
        getFirstAsync: async (sql: string, params: unknown[] = []) => database.prepare(sql).get(...params) ?? null,
        withTransactionAsync: async (work: () => Promise<void>) => {
          database.exec('BEGIN');
          try {
            await work();
            database.exec('COMMIT');
          } catch (error) {
            database.exec('ROLLBACK');
            throw error;
          }
        },
      };
    },
  };
});

const DATABASE_FILE = 'attendance.db';
const sqlite = jest.requireMock('expo-sqlite');

type Modules = {
  LocalPunchQueue: typeof import('./punches/local-punch-queue').LocalPunchQueue;
  cache: typeof import('./local-cache');
  punchDraft: typeof import('./punches/test-helpers').punchDraft;
  serverPunch: typeof import('./punches/test-helpers').serverPunch;
};

/**
 * Loads the app's storage code afresh, as happens when the app starts.
 * The database itself is kept, the way a file on the phone would be.
 */
function startApp(): Modules {
  jest.resetModules();
  // require() is used on purpose here. An import at the top of the file is
  // loaded once; this has to load the modules again on every call.
  /* eslint-disable @typescript-eslint/no-require-imports */
  return {
    LocalPunchQueue: require('./punches/local-punch-queue').LocalPunchQueue,
    cache: require('./local-cache'),
    punchDraft: require('./punches/test-helpers').punchDraft,
    serverPunch: require('./punches/test-helpers').serverPunch,
  };
  /* eslint-enable @typescript-eslint/no-require-imports */
}

function schemaVersion(): number {
  return sqlite.rawDatabaseForTests(DATABASE_FILE).prepare('PRAGMA user_version').get().user_version;
}

beforeEach(() => {
  sqlite.forgetAllDatabasesForTests();
  jest.useRealTimers();
});

describe('setting up the phone database', () => {
  test('a fresh install creates every table and records the version', async () => {
    const { LocalPunchQueue } = startApp();

    await new LocalPunchQueue('user-1').list();

    expect(schemaVersion()).toBe(2);
  });

  test('starting the app again does not repeat the set-up', async () => {
    const firstStart = startApp();
    await new firstStart.LocalPunchQueue('user-1').add(firstStart.punchDraft());

    const secondStart = startApp();
    const queued = await new secondStart.LocalPunchQueue('user-1').list();

    expect(schemaVersion()).toBe(2);
    expect(queued).toHaveLength(1);
  });

  test('a phone with the first version of the app is upgraded, and its queued punch survives', async () => {
    // What the first version of the app left behind: the old tables, no
    // version number, and a punch whose selfie was saved by its full path.
    const oldDatabase = sqlite.rawDatabaseForTests(DATABASE_FILE);
    oldDatabase.exec(`
      CREATE TABLE pending_punches (
        client_event_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, payload TEXT NOT NULL, selfie_path TEXT,
        attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, last_attempt_at TEXT, created_at TEXT NOT NULL
      );
      CREATE TABLE cached_today (user_id TEXT PRIMARY KEY, saved_on TEXT NOT NULL, punches TEXT NOT NULL);
    `);
    const oldPayload = {
      clientEventId: 'old-event',
      siteId: 'site-1',
      type: 'in',
      deviceTime: '2026-01-05T09:00:00.000Z',
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyM: 8,
      isMock: false,
      selfieUri: 'file:///data/user/0/host.exp.exponent/files/selfies/old-event.jpg',
    };
    oldDatabase
      .prepare('INSERT INTO pending_punches (client_event_id, user_id, payload, selfie_path, created_at) VALUES (?, ?, ?, ?, ?)')
      .run('old-event', 'user-1', JSON.stringify(oldPayload), oldPayload.selfieUri, oldPayload.deviceTime);

    const { LocalPunchQueue } = startApp();
    const queued = await new LocalPunchQueue('user-1').list();

    expect(schemaVersion()).toBe(2);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      clientEventId: 'old-event',
      type: 'in',
      selfieFileName: 'old-event.jpg',
      refusedReason: null,
      attempts: 0,
    });
    expect(queued[0]).not.toHaveProperty('selfieUri');
  });
});

describe('the offline punch queue', () => {
  test('punches come back oldest first, whatever order they were added in', async () => {
    const { LocalPunchQueue, punchDraft } = startApp();
    const queue = new LocalPunchQueue('user-1');

    await queue.add(punchDraft({ clientEventId: 'second', deviceTime: '2026-01-05T13:00:00.000Z' }));
    await queue.add(punchDraft({ clientEventId: 'first', deviceTime: '2026-01-05T09:00:00.000Z' }));

    expect((await queue.list()).map((punch) => punch.clientEventId)).toEqual(['first', 'second']);
  });

  test('adding the same punch twice keeps one copy', async () => {
    const { LocalPunchQueue, punchDraft } = startApp();
    const queue = new LocalPunchQueue('user-1');

    await queue.add(punchDraft());
    await queue.add(punchDraft());

    expect(await queue.list()).toHaveLength(1);
  });

  test('a punch keeps everything that was measured, including its selfie file name', async () => {
    const { LocalPunchQueue, punchDraft } = startApp();
    const queue = new LocalPunchQueue('user-1');
    const draft = punchDraft({ selfieFileName: 'event-1.jpg', isMock: true, accuracyM: 12 });

    await queue.add(draft);

    expect((await queue.list())[0]).toMatchObject(draft);
  });

  test('a failed attempt is counted, with its reason and time', async () => {
    const { LocalPunchQueue, punchDraft } = startApp();
    const queue = new LocalPunchQueue('user-1');
    await queue.add(punchDraft());

    await queue.markFailed('event-1', "Can't reach the server.");
    await queue.markFailed('event-1', "Can't reach the server.");
    const [queued] = await queue.list();

    expect(queued.attempts).toBe(2);
    expect(queued.lastError).toBe("Can't reach the server.");
    expect(queued.lastAttemptAt).not.toBeNull();
  });

  test('a refused punch stays listed with its reason', async () => {
    const { LocalPunchQueue, punchDraft } = startApp();
    const queue = new LocalPunchQueue('user-1');
    await queue.add(punchDraft({ deviceTime: new Date().toISOString() }));

    await queue.markRefused('event-1', 'You are not assigned to this site.');

    expect((await queue.list())[0].refusedReason).toBe('You are not assigned to this site.');
  });

  test('a refused punch is forgotten after two days; a waiting punch is kept however old it is', async () => {
    const { LocalPunchQueue, punchDraft } = startApp();
    const queue = new LocalPunchQueue('user-1');
    const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    await queue.add(punchDraft({ clientEventId: 'old-refused', deviceTime: fiveDaysAgo }));
    await queue.add(punchDraft({ clientEventId: 'old-waiting', deviceTime: fiveDaysAgo }));
    await queue.markRefused('old-refused', 'No.');

    const remaining = await queue.list();

    expect(remaining.map((punch) => punch.clientEventId)).toEqual(['old-waiting']);
  });

  test('a delivered punch is removed', async () => {
    const { LocalPunchQueue, punchDraft } = startApp();
    const queue = new LocalPunchQueue('user-1');
    await queue.add(punchDraft());

    await queue.remove('event-1');

    expect(await queue.list()).toEqual([]);
  });

  test("two people sharing a phone never see each other's queued punches", async () => {
    const { LocalPunchQueue, punchDraft } = startApp();
    await new LocalPunchQueue('asha').add(punchDraft({ clientEventId: 'asha-punch' }));
    await new LocalPunchQueue('bilal').add(punchDraft({ clientEventId: 'bilal-punch' }));

    const forBilal = await new LocalPunchQueue('bilal').list();

    expect(forBilal.map((punch) => punch.clientEventId)).toEqual(['bilal-punch']);
  });

  test('queued punches survive the app being closed and reopened', async () => {
    const beforeClosing = startApp();
    await new beforeClosing.LocalPunchQueue('user-1').add(beforeClosing.punchDraft());

    const afterReopening = startApp();

    expect(await new afterReopening.LocalPunchQueue('user-1').list()).toHaveLength(1);
  });
});

describe("the saved copy of today's punches", () => {
  test('is returned on the same day', async () => {
    const { LocalPunchQueue, serverPunch } = startApp();
    const queue = new LocalPunchQueue('user-1');

    await queue.saveTodayCache([serverPunch()]);

    expect(await queue.readTodayCache()).toEqual([serverPunch()]);
  });

  test("is ignored the next day, so yesterday's clock-in does not carry over", async () => {
    const { LocalPunchQueue, serverPunch } = startApp();
    const queue = new LocalPunchQueue('user-1');
    await queue.saveTodayCache([serverPunch()]);

    jest.useFakeTimers({ now: Date.now() + 24 * 60 * 60 * 1000, doNotFake: ['nextTick', 'setImmediate'] });

    expect(await queue.readTodayCache()).toEqual([]);
  });

  test('belongs to one user', async () => {
    const { LocalPunchQueue, serverPunch } = startApp();
    await new LocalPunchQueue('asha').saveTodayCache([serverPunch()]);

    expect(await new LocalPunchQueue('bilal').readTodayCache()).toEqual([]);
  });
});

describe('saved server answers', () => {
  test('an answer can be saved and read back', async () => {
    const { cache } = startApp();

    await cache.writeCachedAnswer('membership:user-1', { role: 'staff', org_name: 'Sunrise Bakery' });

    expect(await cache.readCachedAnswer('membership:user-1')).toEqual({ role: 'staff', org_name: 'Sunrise Bakery' });
  });

  test('nothing saved gives undefined, which is different from a saved "null"', async () => {
    const { cache } = startApp();

    await cache.writeCachedAnswer('membership:no-org-user', null);

    expect(await cache.readCachedAnswer('membership:no-org-user')).toBeNull();
    expect(await cache.readCachedAnswer('membership:never-saved')).toBeUndefined();
  });

  test('saving again replaces the earlier answer', async () => {
    const { cache } = startApp();

    await cache.writeCachedAnswer('my-sites:user-1', ['Main shop']);
    await cache.writeCachedAnswer('my-sites:user-1', ['Main shop', 'Depot']);

    expect(await cache.readCachedAnswer('my-sites:user-1')).toEqual(['Main shop', 'Depot']);
  });

  test('is still there after the app is closed and reopened', async () => {
    const beforeClosing = startApp();
    await beforeClosing.cache.writeCachedAnswer('membership:user-1', { role: 'admin' });

    const afterReopening = startApp();

    expect(await afterReopening.cache.readCachedAnswer('membership:user-1')).toEqual({ role: 'admin' });
  });
});
