import { openLocalDatabase } from '../local-database';
import type { PendingPunch, PunchDraft, ServerPunch } from './types';

/**
 * The phone's own storage for punches that have not reached the server yet
 * (Exercise 5). It is a SQLite database file, so queued punches survive the
 * app being closed, the phone restarting, and days without a connection.
 *
 * Every row belongs to one user. If two people share a phone, one person's
 * queued punches are never sent under the other's account.
 */

/** A refused punch is shown for this long, then forgotten. */
const KEEP_REFUSED_PUNCHES_MS = 2 * 24 * 60 * 60 * 1000;

type PendingRow = {
  payload: string;
  attempts: number;
  last_error: string | null;
  last_attempt_at: string | null;
  refused_reason: string | null;
};

/**
 * What used to be stored for a punch before the selfie was kept by file
 * name. Rows written by an earlier version of the app still look like this.
 */
type StoredDraft = PunchDraft & { selfieUri?: string | null };

/** Local calendar date such as "2026-1-5", used to notice that a cache is from an earlier day. */
function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

/** "file:///data/.../selfies/abc.jpg" -> "abc.jpg". */
function fileNameOf(fileUri: string): string {
  const parts = fileUri.split('/');
  return parts[parts.length - 1];
}

function toPendingPunch(row: PendingRow): PendingPunch {
  const stored = JSON.parse(row.payload) as StoredDraft;
  const { selfieUri, ...draft } = stored;
  return {
    ...draft,
    // Older rows saved the selfie's full path; newer ones save only its name.
    selfieFileName: draft.selfieFileName ?? (selfieUri ? fileNameOf(selfieUri) : null),
    attempts: row.attempts,
    lastError: row.last_error,
    lastAttemptAt: row.last_attempt_at,
    refusedReason: row.refused_reason,
  };
}

export class LocalPunchQueue {
  private readonly userId: string;

  constructor(userId: string) {
    this.userId = userId;
  }

  async add(draft: PunchDraft): Promise<void> {
    const database = await openLocalDatabase();
    await database.runAsync(
      `INSERT OR IGNORE INTO pending_punches (client_event_id, user_id, payload, selfie_path, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [draft.clientEventId, this.userId, JSON.stringify(draft), draft.selfieFileName, draft.deviceTime],
    );
  }

  /**
   * Everything in this user's queue, oldest first: punches still to be
   * sent, and recently refused ones (refusedReason is set on those).
   */
  async list(): Promise<PendingPunch[]> {
    const database = await openLocalDatabase();
    const oldestRefusedToKeep = new Date(Date.now() - KEEP_REFUSED_PUNCHES_MS).toISOString();
    await database.runAsync(
      'DELETE FROM pending_punches WHERE user_id = ? AND refused_reason IS NOT NULL AND created_at < ?',
      [this.userId, oldestRefusedToKeep],
    );

    const rows = await database.getAllAsync<PendingRow>(
      `SELECT payload, attempts, last_error, last_attempt_at, refused_reason
         FROM pending_punches WHERE user_id = ? ORDER BY created_at`,
      [this.userId],
    );
    return rows.map(toPendingPunch);
  }

  /** A temporary failure: the punch stays queued and will be tried again. */
  async markFailed(clientEventId: string, error: string): Promise<void> {
    const database = await openLocalDatabase();
    await database.runAsync(
      `UPDATE pending_punches
          SET attempts = attempts + 1, last_error = ?, last_attempt_at = ?
        WHERE client_event_id = ?`,
      [error, new Date().toISOString(), clientEventId],
    );
  }

  /** A final "no" from the server: the punch is kept for display but never sent again. */
  async markRefused(clientEventId: string, reason: string): Promise<void> {
    const database = await openLocalDatabase();
    await database.runAsync('UPDATE pending_punches SET refused_reason = ? WHERE client_event_id = ?', [
      reason,
      clientEventId,
    ]);
  }

  /** Called only after the server has confirmed it stored the punch. */
  async remove(clientEventId: string): Promise<void> {
    const database = await openLocalDatabase();
    await database.runAsync('DELETE FROM pending_punches WHERE client_event_id = ?', [clientEventId]);
  }

  /** Remembers the server's list for today, so the screen still works with no connection. */
  async saveTodayCache(punches: ServerPunch[]): Promise<void> {
    const database = await openLocalDatabase();
    await database.runAsync(
      'INSERT OR REPLACE INTO cached_today (user_id, saved_on, punches) VALUES (?, ?, ?)',
      [this.userId, todayKey(), JSON.stringify(punches)],
    );
  }

  /** The remembered list, or an empty one if it is from an earlier day. */
  async readTodayCache(): Promise<ServerPunch[]> {
    const database = await openLocalDatabase();
    const row = await database.getFirstAsync<{ saved_on: string; punches: string }>(
      'SELECT saved_on, punches FROM cached_today WHERE user_id = ?',
      [this.userId],
    );
    if (!row || row.saved_on !== todayKey()) {
      return [];
    }
    return JSON.parse(row.punches) as ServerPunch[];
  }
}
