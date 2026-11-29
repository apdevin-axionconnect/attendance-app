import * as SQLite from 'expo-sqlite';

import type { PendingPunch, PunchDraft, ServerPunch } from './types';

/**
 * The phone's own storage for punches that have not reached the server yet
 * (Exercise 5). It is a SQLite database file, so queued punches survive the
 * app being closed, the phone restarting, and days without a connection.
 *
 * Every row belongs to one user. If two people share a phone, one person's
 * queued punches are never sent under the other's account.
 */

const DATABASE_NAME = 'attendance.db';

const CREATE_TABLES = `
  CREATE TABLE IF NOT EXISTS pending_punches (
    client_event_id TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL,
    payload         TEXT NOT NULL,
    selfie_path     TEXT,
    attempts        INTEGER NOT NULL DEFAULT 0,
    last_error      TEXT,
    last_attempt_at TEXT,
    created_at      TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cached_today (
    user_id    TEXT PRIMARY KEY,
    saved_on   TEXT NOT NULL,
    punches    TEXT NOT NULL
  );
`;

type PendingRow = {
  payload: string;
  selfie_path: string | null;
  attempts: number;
  last_error: string | null;
  last_attempt_at: string | null;
};

// Opened once and shared, so every caller uses the same connection.
let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

function openDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(DATABASE_NAME).then(async (database) => {
      await database.execAsync(CREATE_TABLES);
      return database;
    });
  }
  return databasePromise;
}

/** Local calendar date such as "2026-1-5", used to notice that a cache is from an earlier day. */
function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

export class LocalPunchQueue {
  private readonly userId: string;

  constructor(userId: string) {
    this.userId = userId;
  }

  async add(draft: PunchDraft): Promise<void> {
    const database = await openDatabase();
    await database.runAsync(
      `INSERT OR IGNORE INTO pending_punches (client_event_id, user_id, payload, selfie_path, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [draft.clientEventId, this.userId, JSON.stringify(draft), draft.selfieUri, draft.deviceTime],
    );
  }

  /** Queued punches for this user, oldest first. */
  async list(): Promise<PendingPunch[]> {
    const database = await openDatabase();
    const rows = await database.getAllAsync<PendingRow>(
      `SELECT payload, selfie_path, attempts, last_error, last_attempt_at
         FROM pending_punches WHERE user_id = ? ORDER BY created_at`,
      [this.userId],
    );
    return rows.map((row) => ({
      ...(JSON.parse(row.payload) as PunchDraft),
      attempts: row.attempts,
      lastError: row.last_error,
      lastAttemptAt: row.last_attempt_at,
    }));
  }

  async markFailed(clientEventId: string, error: string): Promise<void> {
    const database = await openDatabase();
    await database.runAsync(
      `UPDATE pending_punches
          SET attempts = attempts + 1, last_error = ?, last_attempt_at = ?
        WHERE client_event_id = ?`,
      [error, new Date().toISOString(), clientEventId],
    );
  }

  /** Called only after the server has confirmed it stored the punch. */
  async remove(clientEventId: string): Promise<void> {
    const database = await openDatabase();
    await database.runAsync('DELETE FROM pending_punches WHERE client_event_id = ?', [clientEventId]);
  }

  /** Remembers the server's list for today, so the screen still works with no connection. */
  async saveTodayCache(punches: ServerPunch[]): Promise<void> {
    const database = await openDatabase();
    await database.runAsync(
      'INSERT OR REPLACE INTO cached_today (user_id, saved_on, punches) VALUES (?, ?, ?)',
      [this.userId, todayKey(), JSON.stringify(punches)],
    );
  }

  /** The remembered list, or an empty one if it is from an earlier day. */
  async readTodayCache(): Promise<ServerPunch[]> {
    const database = await openDatabase();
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
