import { ApiError, NetworkError } from '../api-client';
import { isDueForRetry } from './backoff';
import { countWaiting, mergeTodayPunches, wasMadeOffline } from './today';
import type { PendingPunch, PunchDraft, PunchView, ServerPunch } from './types';

/**
 * The repository pattern (Exercise 5).
 *
 * Screens ask this interface for punches and never know whether the answer
 * came from the phone's queue or from the server. That keeps every screen
 * simple, and means the storage could be swapped without touching them.
 */
export interface PunchRepository {
  /** Saves a punch on the phone. It is never lost from this point on. */
  record(draft: PunchDraft): Promise<void>;
  /**
   * Today's punches using only what is on the phone: the queue plus the
   * server's last known list. Instant, and works with no connection.
   */
  listTodayFromPhone(): Promise<PunchView[]>;
  /** Today's punches after asking the server. Falls back to the phone's copy if it cannot be reached. */
  listToday(): Promise<PunchView[]>;
  /** How many punches are still waiting to reach the server. */
  countPending(): Promise<number>;
  /**
   * Sends queued punches to the server. With force, the retry delay is
   * skipped (used by the "Sync now" button).
   */
  sync(options: { force: boolean }): Promise<void>;
}

/** What the repository needs from the phone's storage. LocalPunchQueue provides it. */
export interface PunchQueue {
  add(draft: PunchDraft): Promise<void>;
  list(): Promise<PendingPunch[]>;
  markFailed(clientEventId: string, error: string): Promise<void>;
  markRefused(clientEventId: string, reason: string): Promise<void>;
  remove(clientEventId: string): Promise<void>;
  saveTodayCache(punches: ServerPunch[]): Promise<void>;
  readTodayCache(): Promise<ServerPunch[]>;
}

/** What the repository needs from the server. RemotePunchApi provides it. */
export interface PunchServer {
  fetchToday(): Promise<ServerPunch[]>;
  /** Resolves to false when the selfie file is no longer on the phone. */
  uploadSelfie(clientEventId: string, selfieFileName: string): Promise<boolean>;
  submitPunch(draft: PunchDraft, isOffline: boolean): Promise<ServerPunch>;
  /** Removes the local selfie file once it is no longer needed. */
  discardSelfie(selfieFileName: string): void;
}

/**
 * Offline-first implementation: every punch is written to the local queue
 * first, then a sync step delivers it to the server exactly once.
 *
 * "Exactly once" holds even if the app is killed half-way through, because:
 *   1. the queue row is deleted only after the server confirms the punch, and
 *   2. the server ignores a client_event_id it has already stored.
 * So a punch may be SENT twice, but it is only ever STORED once.
 *
 * The queue and the server are passed in rather than created here. The real
 * ones are wired up in create-punch-repository.ts; tests pass in stand-ins.
 */
export class OfflineFirstPunchRepository implements PunchRepository {
  private readonly queue: PunchQueue;
  private readonly server: PunchServer;
  /** The sync that is running now, if any, so two never run side by side. */
  private runningSync: Promise<void> | null = null;
  /** Set when sync is asked for while one is running: it then runs once more. */
  private isAnotherRunWanted = false;

  constructor(queue: PunchQueue, server: PunchServer) {
    this.queue = queue;
    this.server = server;
  }

  async record(draft: PunchDraft): Promise<void> {
    await this.queue.add(draft);
  }

  async listTodayFromPhone(): Promise<PunchView[]> {
    return mergeTodayPunches(await this.queue.readTodayCache(), await this.queue.list());
  }

  async listToday(): Promise<PunchView[]> {
    try {
      const serverPunches = await this.server.fetchToday();
      await this.queue.saveTodayCache(serverPunches);
      return mergeTodayPunches(serverPunches, await this.queue.list());
    } catch {
      // No connection: fall back to what the server told us last time today.
      return this.listTodayFromPhone();
    }
  }

  async countPending(): Promise<number> {
    return countWaiting(await this.queue.list());
  }

  sync(options: { force: boolean }): Promise<void> {
    if (this.runningSync) {
      // A punch recorded while a sync is running was not in the list that
      // sync read. Asking for one more run makes sure it is not left behind.
      this.isAnotherRunWanted = true;
      return this.runningSync;
    }

    this.runningSync = this.syncUntilCaughtUp(options.force).finally(() => {
      this.runningSync = null;
    });
    return this.runningSync;
  }

  private async syncUntilCaughtUp(force: boolean): Promise<void> {
    do {
      this.isAnotherRunWanted = false;
      await this.sendQueuedPunches(force);
    } while (this.isAnotherRunWanted);
  }

  private async sendQueuedPunches(force: boolean): Promise<void> {
    const queuedPunches = await this.queue.list();

    for (const queued of queuedPunches) {
      const now = new Date();
      const isWaiting = queued.refusedReason === null;
      if (!isWaiting || (!force && !isDueForRetry(queued.attempts, queued.lastAttemptAt, now))) {
        continue;
      }

      try {
        await this.sendOne(queued, now);
      } catch (error) {
        const shouldStop = await this.handleFailure(queued, error);
        if (shouldStop) {
          return;
        }
      }
    }
  }

  private async sendOne(queued: PendingPunch, now: Date): Promise<void> {
    if (queued.selfieFileName) {
      await this.uploadSelfieIfPossible(queued.clientEventId, queued.selfieFileName);
    }
    await this.server.submitPunch(queued, wasMadeOffline(queued, now));

    // Only now, with the server's confirmation, is the local copy removed.
    await this.queue.remove(queued.clientEventId);
    if (queued.selfieFileName) {
      this.server.discardSelfie(queued.selfieFileName);
    }
  }

  /**
   * Uploads the selfie, but never lets the selfie cost the punch.
   *
   * If the file has gone missing, or the server refuses it for good (too
   * large, not a JPEG), the punch is still sent. The server then flags it
   * "no selfie" for an admin to review, which is far better than the
   * clock-in itself being thrown away. A failure that may pass later (no
   * connection, signed out) is passed on, so the whole punch is retried.
   */
  private async uploadSelfieIfPossible(clientEventId: string, selfieFileName: string): Promise<void> {
    try {
      await this.server.uploadSelfie(clientEventId, selfieFileName);
    } catch (error) {
      const isRefusedForGood = error instanceof ApiError && error.isPermanent;
      if (!isRefusedForGood) {
        throw error;
      }
    }
  }

  /**
   * Records why a punch could not be sent. Returns true when the rest of
   * the queue should wait for the next run.
   */
  private async handleFailure(queued: PendingPunch, error: unknown): Promise<boolean> {
    const message = error instanceof Error ? error.message : 'Sync failed.';

    if (error instanceof ApiError && error.isPermanent) {
      // The server understood and said no for good (for example the person
      // was unassigned from the site). Retrying would fail for ever, so the
      // punch is set aside and shown to the person instead.
      await this.queue.markRefused(queued.clientEventId, message);
      return false;
    }

    await this.queue.markFailed(queued.clientEventId, message);
    // Still offline, or signed out: the remaining punches would fail the
    // same way. They stay queued and are sent after the next sign-in.
    const isSignedOut = error instanceof ApiError && error.isSignedOut;
    return error instanceof NetworkError || isSignedOut;
  }
}
