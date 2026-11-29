import { config } from '../config.ts';
import { pool } from '../db/pool.ts';

/**
 * Hourly job: delete selfies that are older than the retention period
 * (SELFIE_RETENTION_DAYS, 90 by default).
 *
 * A selfie is personal data kept for one purpose: letting an admin check a
 * clock-in. After a few months that purpose has passed, so the photo is
 * removed. The punch itself stays, with its time, place and any face score.
 *
 * Both steps run in one transaction, so a punch never points at a selfie
 * that no longer exists.
 */
export async function deleteOldSelfies(): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const deleted = await client.query<{ path: string }>(
      `DELETE FROM selfies
        WHERE created_at < now() - make_interval(days => $1)
        RETURNING path`,
      [config.selfieRetentionDays],
    );
    const deletedPaths = deleted.rows.map((row) => row.path);
    await client.query('UPDATE punches SET selfie_path = NULL WHERE selfie_path = ANY($1::text[])', [deletedPaths]);
    await client.query('COMMIT');
    return deletedPaths.length;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
