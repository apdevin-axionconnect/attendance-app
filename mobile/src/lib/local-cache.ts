import { openLocalDatabase } from './local-database';

/**
 * Remembers the server's last answer to a request, so a screen can still
 * show something when the phone has no connection.
 *
 * Keys include the user's id (for example "membership:<user id>"), so two
 * people who share a phone never see each other's cached answers.
 *
 * Nothing secret is kept here. The session token lives in the phone's
 * secure storage, not in this database.
 */

/** Saves an answer. `null` is a real answer ("no organisation") and is saved like any other. */
export async function writeCachedAnswer(cacheKey: string, answer: unknown): Promise<void> {
  const database = await openLocalDatabase();
  await database.runAsync(
    'INSERT OR REPLACE INTO cached_answers (cache_key, answer, saved_at) VALUES (?, ?, ?)',
    [cacheKey, JSON.stringify(answer), new Date().toISOString()],
  );
}

/** The saved answer, or undefined when nothing has been saved under this key. */
export async function readCachedAnswer<T>(cacheKey: string): Promise<T | undefined> {
  const database = await openLocalDatabase();
  const row = await database.getFirstAsync<{ answer: string }>(
    'SELECT answer FROM cached_answers WHERE cache_key = ?',
    [cacheKey],
  );
  return row ? (JSON.parse(row.answer) as T) : undefined;
}
