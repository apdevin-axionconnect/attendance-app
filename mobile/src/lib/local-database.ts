import * as SQLite from 'expo-sqlite';

/**
 * The phone's own SQLite database file. It holds what the app must not
 * lose or must be able to show with no connection: punches waiting to be
 * sent, and the last answers the server gave.
 *
 * The database is opened once and shared, so every caller uses the same
 * connection.
 */

const DATABASE_NAME = 'attendance.db';

/**
 * Changes to the database's structure, in order. The database remembers how
 * many it has applied (SQLite's "user_version"), so each change runs
 * exactly once per phone, including phones that installed an earlier
 * version of the app. To change the structure, add a new entry at the end;
 * never edit an existing one.
 */
const MIGRATIONS: string[] = [
  // 1: the offline punch queue, and the server's punch list for today.
  `CREATE TABLE IF NOT EXISTS pending_punches (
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
   );`,

  // 2: a reason for punches the server will never accept, and a general
  //    store for the last answer to any request (membership, sites).
  `ALTER TABLE pending_punches ADD COLUMN refused_reason TEXT;
   CREATE TABLE IF NOT EXISTS cached_answers (
     cache_key TEXT PRIMARY KEY,
     answer    TEXT NOT NULL,
     saved_at  TEXT NOT NULL
   );`,
];

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function applyMigrations(database: SQLite.SQLiteDatabase): Promise<void> {
  const row = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const appliedCount = row?.user_version ?? 0;

  for (let index = appliedCount; index < MIGRATIONS.length; index += 1) {
    // The change and the note that it was applied are saved together or not
    // at all. If the app were killed between the two, the change would run
    // again on the next start and fail ("column already exists").
    await database.withTransactionAsync(async () => {
      await database.execAsync(MIGRATIONS[index]);
      // PRAGMA does not accept a "?" placeholder; the value is a number we computed.
      await database.execAsync(`PRAGMA user_version = ${index + 1}`);
    });
  }
}

export function openLocalDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(DATABASE_NAME).then(async (database) => {
      await applyMigrations(database);
      return database;
    });
  }
  return databasePromise;
}
