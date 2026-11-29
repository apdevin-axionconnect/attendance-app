import { NetworkError } from '../api';
import { isDueForRetry } from './backoff';
import { LocalPunchQueue } from './local-punch-queue';
import { RemotePunchApi } from './remote-punch-api';
import { deleteSelfie } from './selfie-files';
import { mergeTodayPunches, wasMadeOffline } from './today';
import type { PendingPunch, PunchDraft, PunchView } from './types';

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
  /** Today's punches: the server's list plus anything still queued. */
  listToday(): Promise<PunchView[]>;
  /** How many punches are still waiting to reach the server. */
  countPending(): Promise<number>;
  /**
   * Sends queued punches to the server. With force, the retry delay is
   * skipped (used by the "Sync now" button).
   */
  sync(options: { force: boolean }): Promise<void>;
}

/**
 * Offline-first implementation: every punch is written to the local queue
 * first, then a sync step delivers it to the server exactly once.
 *
 * "Exactly once" holds even if the app is killed half-way through, because:
 *   1. the queue row is deleted only after the server confirms the punch, and
 *   2. the server ignores a client_event_id it has already stored.
 * So a punch may be SENT twice, but it is only ever STORED once.
 */
export class OfflineFirstPunchRepository implements PunchRepository {
  private readonly queue: LocalPunchQueue;
  private readonly remote: RemotePunchApi;
  /** The sync that is running now, if any, so two never run side by side. */
  private runningSync: Promise<void> | null = null;

  constructor(queue: LocalPunchQueue, remote: RemotePunchApi) {
    this.queue = queue;
    this.remote = remote;
  }

  async record(draft: PunchDraft): Promise<void> {
    await this.queue.add(draft);
  }

  async listToday(): Promise<PunchView[]> {
    const pending = await this.queue.list();
    try {
      const serverPunches = await this.remote.fetchToday();
      await this.queue.saveTodayCache(serverPunches);
      return mergeTodayPunches(serverPunches, pending);
    } catch {
      // No connection: fall back to what the server told us last time today.
      return mergeTodayPunches(await this.queue.readTodayCache(), pending);
    }
  }

  async countPending(): Promise<number> {
    return (await this.queue.list()).length;
  }

  sync(options: { force: boolean }): Promise<void> {
    if (!this.runningSync) {
      this.runningSync = this.sendQueuedPunches(options.force).finally(() => {
        this.runningSync = null;
      });
    }
    return this.runningSync;
  }

  private async sendQueuedPunches(force: boolean): Promise<void> {
    const pendingPunches = await this.queue.list();

    for (const pending of pendingPunches) {
      const now = new Date();
      if (!force && !isDueForRetry(pending.attempts, pending.lastAttemptAt, now)) {
        continue;
      }

      try {
        await this.sendOne(pending, now);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Sync failed.';
        await this.queue.markFailed(pending.clientEventId, message);
        if (error instanceof NetworkError) {
          // Still offline, so the remaining punches would fail the same way.
          return;
        }
      }
    }
  }

  private async sendOne(pending: PendingPunch, now: Date): Promise<void> {
    if (pending.selfieUri) {
      await this.remote.uploadSelfie(pending.clientEventId, pending.selfieUri);
    }
    await this.remote.submitPunch(pending, wasMadeOffline(pending, now));

    // Only now, with the server's confirmation, is the local copy removed.
    await this.queue.remove(pending.clientEventId);
    if (pending.selfieUri) {
      deleteSelfie(pending.selfieUri);
    }
  }
}

export function createPunchRepository(userId: string): PunchRepository {
  return new OfflineFirstPunchRepository(new LocalPunchQueue(userId), new RemotePunchApi());
}
