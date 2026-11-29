import { ApiError, NetworkError } from '../api-client';
import { OfflineFirstPunchRepository, type PunchQueue, type PunchServer } from './punch-repository';
import { punchDraft, serverPunch } from './test-helpers';
import type { PendingPunch, PunchDraft, ServerPunch } from './types';

/**
 * Tests for the offline-first sync (Exercise 5). The phone's SQLite queue
 * and the server are replaced by small in-memory stand-ins, so every
 * failure can be staged exactly: no network, a lost answer, a refusal.
 */

/** Stands in for the SQLite queue: same behaviour, kept in an array. */
class FakeQueue implements PunchQueue {
  rows: PendingPunch[] = [];
  todayCache: ServerPunch[] = [];

  async add(draft: PunchDraft) {
    const alreadyQueued = this.rows.some((row) => row.clientEventId === draft.clientEventId);
    if (!alreadyQueued) {
      this.rows.push({ ...draft, attempts: 0, lastError: null, lastAttemptAt: null, refusedReason: null });
    }
  }
  async list() {
    return this.rows.map((row) => ({ ...row }));
  }
  async markFailed(clientEventId: string, error: string) {
    const row = this.find(clientEventId);
    row.attempts += 1;
    row.lastError = error;
    row.lastAttemptAt = new Date().toISOString();
  }
  async markRefused(clientEventId: string, reason: string) {
    this.find(clientEventId).refusedReason = reason;
  }
  async remove(clientEventId: string) {
    this.rows = this.rows.filter((row) => row.clientEventId !== clientEventId);
  }
  async saveTodayCache(punches: ServerPunch[]) {
    this.todayCache = punches;
  }
  async readTodayCache() {
    return this.todayCache;
  }
  private find(clientEventId: string): PendingPunch {
    return this.rows.find((row) => row.clientEventId === clientEventId) as PendingPunch;
  }
}

/** Stands in for the server. Like the real one, it stores each client_event_id only once. */
class FakeServer implements PunchServer {
  /** Punches the server has stored, by client_event_id. */
  stored = new Map<string, { draft: PunchDraft; isOffline: boolean }>();
  uploadedSelfies: string[] = [];
  discardedSelfies: string[] = [];
  submitAttempts = 0;
  /** Set to make the next calls fail the way a test needs. */
  failWith: Error | null = null;
  /** When true, the punch IS stored but the answer never reaches the phone. */
  loseTheAnswer = false;
  selfieFileExists = true;
  /** Set to make only the selfie upload fail. */
  selfieUploadFailsWith: Error | null = null;
  /** Runs in the middle of submitPunch, to stage something happening during a sync. */
  whileSubmitting: (() => Promise<void>) | null = null;

  async fetchToday() {
    if (this.failWith) throw this.failWith;
    return [...this.stored.values()].map(({ draft }) =>
      serverPunch({ client_event_id: draft.clientEventId, type: draft.type, punched_at: draft.deviceTime }),
    );
  }
  async uploadSelfie(_clientEventId: string, selfieFileName: string) {
    if (this.failWith) throw this.failWith;
    if (this.selfieUploadFailsWith) throw this.selfieUploadFailsWith;
    if (!this.selfieFileExists) return false;
    this.uploadedSelfies.push(selfieFileName);
    return true;
  }
  async submitPunch(draft: PunchDraft, isOffline: boolean) {
    this.submitAttempts += 1;
    if (this.failWith) throw this.failWith;
    if (this.whileSubmitting) {
      const stagedEvent = this.whileSubmitting;
      this.whileSubmitting = null;
      await stagedEvent();
    }
    if (!this.stored.has(draft.clientEventId)) {
      this.stored.set(draft.clientEventId, { draft, isOffline });
    }
    if (this.loseTheAnswer) {
      this.loseTheAnswer = false;
      throw new NetworkError();
    }
    return serverPunch({ client_event_id: draft.clientEventId });
  }
  discardSelfie(selfieFileName: string) {
    this.discardedSelfies.push(selfieFileName);
  }
}

function setUp() {
  const queue = new FakeQueue();
  const server = new FakeServer();
  const repository = new OfflineFirstPunchRepository(queue, server);
  return { queue, server, repository };
}

describe('recording a punch', () => {
  test('it is on the phone, and shown as waiting, before any network call', async () => {
    const { repository, server } = setUp();

    await repository.record(punchDraft());
    const today = await repository.listTodayFromPhone();

    expect(today).toHaveLength(1);
    expect(today[0].status).toBe('pending');
    expect(await repository.countPending()).toBe(1);
    expect(server.submitAttempts).toBe(0);
  });

  test('recording the same punch twice queues it once', async () => {
    const { repository } = setUp();

    await repository.record(punchDraft());
    await repository.record(punchDraft());

    expect(await repository.countPending()).toBe(1);
  });
});

describe('syncing', () => {
  test('a queued punch is uploaded with its selfie, then removed from the phone', async () => {
    const { repository, server, queue } = setUp();
    await repository.record(punchDraft({ selfieFileName: 'event-1.jpg' }));

    await repository.sync({ force: true });

    expect(server.uploadedSelfies).toEqual(['event-1.jpg']);
    expect(server.stored.size).toBe(1);
    expect(queue.rows).toHaveLength(0);
    expect(server.discardedSelfies).toEqual(['event-1.jpg']);
  });

  test('with no connection the punch stays queued and nothing is lost', async () => {
    const { repository, server, queue } = setUp();
    server.failWith = new NetworkError();
    await repository.record(punchDraft());

    await repository.sync({ force: true });

    expect(queue.rows).toHaveLength(1);
    expect(queue.rows[0].attempts).toBe(1);
    expect(queue.rows[0].lastError).toContain("Can't reach the server");
  });

  test('with no connection the rest of the queue is not attempted', async () => {
    const { repository, server } = setUp();
    server.failWith = new NetworkError();
    await repository.record(punchDraft({ clientEventId: 'event-1' }));
    await repository.record(punchDraft({ clientEventId: 'event-2', type: 'out' }));

    await repository.sync({ force: true });

    expect(server.submitAttempts).toBe(1);
  });

  test('exactly once: if the answer is lost after the server stored the punch, the retry does not duplicate it', async () => {
    const { repository, server, queue } = setUp();
    await repository.record(punchDraft());
    server.loseTheAnswer = true;

    await repository.sync({ force: true }); // stored on the server, but the phone never hears back
    expect(queue.rows).toHaveLength(1);

    await repository.sync({ force: true }); // the phone sends it again

    expect(server.submitAttempts).toBe(2);
    expect(server.stored.size).toBe(1);
    expect(queue.rows).toHaveLength(0);
  });

  test('a punch sent straight away is marked online; one that failed first is marked offline', async () => {
    const { repository, server } = setUp();
    const justNow = new Date().toISOString();
    await repository.record(punchDraft({ clientEventId: 'quick', deviceTime: justNow }));
    await repository.sync({ force: true });

    server.failWith = new NetworkError();
    await repository.record(punchDraft({ clientEventId: 'delayed', deviceTime: justNow }));
    await repository.sync({ force: true });
    server.failWith = null;
    await repository.sync({ force: true });

    expect(server.stored.get('quick')?.isOffline).toBe(false);
    expect(server.stored.get('delayed')?.isOffline).toBe(true);
  });

  test('a failed punch waits for its retry delay, unless the user taps Sync now', async () => {
    const { repository, server } = setUp();
    server.failWith = new NetworkError();
    await repository.record(punchDraft());
    await repository.sync({ force: true });
    server.failWith = null;

    await repository.sync({ force: false }); // too soon: 5 seconds have not passed
    expect(server.stored.size).toBe(0);

    await repository.sync({ force: true }); // "Sync now" skips the wait
    expect(server.stored.size).toBe(1);
  });

  test('a punch whose selfie file has gone missing is still sent', async () => {
    const { repository, server, queue } = setUp();
    server.selfieFileExists = false;
    await repository.record(punchDraft({ selfieFileName: 'lost.jpg' }));

    await repository.sync({ force: true });

    expect(server.uploadedSelfies).toEqual([]);
    expect(server.stored.size).toBe(1);
    expect(queue.rows).toHaveLength(0);
  });

  test('a punch recorded while a sync is running is sent by that same sync', async () => {
    const { repository, server, queue } = setUp();
    await repository.record(punchDraft({ clientEventId: 'first' }));
    // While "first" is on its way, the person makes a second punch and the app asks for a sync.
    server.whileSubmitting = async () => {
      await repository.record(punchDraft({ clientEventId: 'second', type: 'break_start' }));
      void repository.sync({ force: true });
    };

    await repository.sync({ force: true });

    expect([...server.stored.keys()]).toEqual(['first', 'second']);
    expect(queue.rows).toHaveLength(0);
  });
});

describe('a punch the server refuses for good', () => {
  const notAssigned = new ApiError(403, 'You are not assigned to this site. Ask your admin.');

  test('is set aside instead of being retried for ever', async () => {
    const { repository, server, queue } = setUp();
    await repository.record(punchDraft());
    server.failWith = notAssigned;

    await repository.sync({ force: true });
    await repository.sync({ force: true });

    expect(server.submitAttempts).toBe(1);
    expect(queue.rows[0].refusedReason).toBe('You are not assigned to this site. Ask your admin.');
  });

  test('no longer counts as waiting, and is shown as refused', async () => {
    const { repository, server } = setUp();
    await repository.record(punchDraft());
    server.failWith = notAssigned;
    await repository.sync({ force: true });

    const today = await repository.listTodayFromPhone();

    expect(await repository.countPending()).toBe(0);
    expect(today[0]).toMatchObject({ status: 'refused', syncError: notAssigned.message });
  });

  test('does not hold up the punches queued behind it', async () => {
    const { queue, repository } = setUp();
    const refusingFirst = new (class extends FakeServer {
      async submitPunch(draft: PunchDraft, isOffline: boolean) {
        if (draft.clientEventId === 'bad') {
          this.submitAttempts += 1;
          throw notAssigned;
        }
        return super.submitPunch(draft, isOffline);
      }
    })();
    const repositoryWithRefusal = new OfflineFirstPunchRepository(queue, refusingFirst);
    await repository.record(punchDraft({ clientEventId: 'bad' }));
    await repository.record(punchDraft({ clientEventId: 'good', type: 'out' }));

    await repositoryWithRefusal.sync({ force: true });

    expect([...refusingFirst.stored.keys()]).toEqual(['good']);
  });

  test('a temporary server fault (500) is retried, not refused', async () => {
    const { repository, server, queue } = setUp();
    await repository.record(punchDraft());
    server.failWith = new ApiError(500, 'Something went wrong.');

    await repository.sync({ force: true });

    expect(queue.rows[0].refusedReason).toBeNull();
    expect(queue.rows[0].attempts).toBe(1);
  });
});

describe('failures that must never cost a punch', () => {
  test('an expired session keeps the punch waiting, and it is sent after signing in again', async () => {
    const { repository, server, queue } = setUp();
    await repository.record(punchDraft());
    server.failWith = new ApiError(401, 'Your session has expired. Please sign in again.');

    await repository.sync({ force: true });

    expect(queue.rows).toHaveLength(1);
    expect(queue.rows[0].refusedReason).toBeNull();
    expect(await repository.countPending()).toBe(1);

    server.failWith = null; // the person has signed in again
    await repository.sync({ force: true });

    expect(server.stored.size).toBe(1);
    expect(queue.rows).toHaveLength(0);
  });

  test('an expired session stops the run, so the rest of the queue is not tried', async () => {
    const { repository, server } = setUp();
    await repository.record(punchDraft({ clientEventId: 'first' }));
    await repository.record(punchDraft({ clientEventId: 'second', type: 'out' }));
    server.failWith = new ApiError(401, 'Your session has expired.');

    await repository.sync({ force: true });

    expect(server.submitAttempts).toBe(1);
  });

  test('a selfie the server refuses does not cost the punch: it is sent without the selfie', async () => {
    const { repository, server, queue } = setUp();
    await repository.record(punchDraft({ selfieFileName: 'event-1.jpg' }));
    server.selfieUploadFailsWith = new ApiError(413, 'The photo is too large.');

    await repository.sync({ force: true });

    expect(server.stored.size).toBe(1);
    expect(queue.rows).toHaveLength(0);
  });

  test('a selfie upload that fails for lack of connection is retried with the punch', async () => {
    const { repository, server, queue } = setUp();
    await repository.record(punchDraft({ selfieFileName: 'event-1.jpg' }));
    server.selfieUploadFailsWith = new NetworkError();

    await repository.sync({ force: true });
    expect(server.stored.size).toBe(0);
    expect(queue.rows[0].refusedReason).toBeNull();

    server.selfieUploadFailsWith = null;
    await repository.sync({ force: true });

    expect(server.uploadedSelfies).toEqual(['event-1.jpg']);
    expect(server.stored.size).toBe(1);
  });
});

describe('listing today', () => {
  test("the server's list is remembered, and used when the server cannot be reached", async () => {
    const { repository, server } = setUp();
    await repository.record(punchDraft());
    await repository.sync({ force: true });
    await repository.listToday(); // online: fetches and remembers

    server.failWith = new NetworkError();
    const todayWhileOffline = await repository.listToday();

    expect(todayWhileOffline).toHaveLength(1);
    expect(todayWhileOffline[0].status).toBe('accepted');
  });
});
