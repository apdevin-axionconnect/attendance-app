import { config } from '../config.ts';
import { pool } from '../db/pool.ts';
import { rollUpAroundPunch } from '../jobs/rollup.ts';
import { publishPunchChanged } from '../realtime/punch-events.ts';
import {
  embedFace,
  FaceServiceUnavailableError,
  isFaceServiceConfigured,
  NoFaceFoundError,
  UnreadableImageError,
} from './face-service-client.ts';

/** Punches older than this are no longer worth scoring. */
const RETRY_WINDOW = '7 days';
const MAX_PUNCHES_PER_RUN = 50;

/**
 * Compares the selfie of one punch with the face its owner enrolled, and
 * writes the result (Exercise 9).
 *
 * This always runs AFTER the punch is saved, never as part of clocking in.
 * If the face service is down, the punch stays as it is and is picked up
 * later by verifyUncheckedPunches(). That is graceful degradation: the
 * extra check is lost for a while, the core feature is not.
 *
 * Returns false only when the face service could not be reached.
 */
export async function verifyPunchFace(punchId: string): Promise<boolean> {
  // The server's own database role is used throughout: staff are not
  // allowed to read embeddings or to write a score.
  const found = await pool.query<{
    org_id: string;
    membership_id: string;
    selfie: Buffer;
    is_enrolled: boolean;
  }>(
    `SELECT p.org_id, p.membership_id, s.content AS selfie,
            EXISTS (SELECT 1 FROM face_enrolments e
                     WHERE e.membership_id = p.membership_id AND e.is_active) AS is_enrolled
       FROM punches p
       JOIN selfies s ON s.path = p.selfie_path
      WHERE p.id = $1 AND p.face_checked_at IS NULL`,
    [punchId],
  );
  const punch = found.rows[0];
  if (!punch) {
    return true; // already checked, or it has no selfie
  }

  if (!punch.is_enrolled) {
    // Nothing to compare with. Marked as checked so it is not retried.
    await pool.query('UPDATE punches SET face_checked_at = now() WHERE id = $1', [punchId]);
    return true;
  }

  try {
    const selfieFace = await embedFace(punch.selfie);
    await saveScore(punchId, punch.membership_id, selfieFace.vector);
  } catch (error) {
    if (error instanceof NoFaceFoundError) {
      await flagPunch(punchId, 'no face in selfie');
    } else if (error instanceof UnreadableImageError) {
      await flagPunch(punchId, 'unreadable selfie');
    } else if (error instanceof FaceServiceUnavailableError) {
      return false; // left unchecked on purpose, so the retry job finds it
    } else {
      throw error;
    }
  }

  publishPunchChanged(punch.org_id);
  return true;
}

/**
 * Stores the similarity between the selfie and the enrolled face, and flags
 * the punch when it is below the threshold.
 *
 * The similarity is worked out inside Postgres by the pgvector extension:
 * "<=>" is cosine distance, so 1 minus that is cosine similarity (1 = the
 * same direction, 0 = unrelated). An accepted punch that fails becomes
 * flagged; a punch that is already flagged or decided keeps its status.
 */
async function saveScore(punchId: string, membershipId: string, selfieVector: string): Promise<void> {
  const saved = await pool.query<{ status: string; work_date: string }>(
    `UPDATE punches p
        SET face_score = match.score,
            face_checked_at = now(),
            -- The organisation chooses: send a mismatch to an admin, or turn it down at once.
            status = CASE WHEN match.score < $3 AND p.status = 'accepted'
                          THEN (SELECT CASE WHEN o.face_mismatch_action = 'reject' THEN 'rejected' ELSE 'flagged' END
                                  FROM organisations o WHERE o.id = p.org_id)::punch_status
                          ELSE p.status END,
            flag_reason = CASE WHEN match.score < $3 AND p.status = 'accepted' THEN 'face mismatch' ELSE p.flag_reason END
       FROM (SELECT GREATEST(0, LEAST(1, 1 - (e.embedding <=> $2::vector)))::real AS score
               FROM face_enrolments e
              WHERE e.membership_id = $4 AND e.is_active) AS match
      WHERE p.id = $1
      RETURNING p.status,
                (p.punched_at AT TIME ZONE (SELECT o.timezone FROM organisations o WHERE o.id = p.org_id))::date::text AS work_date`,
    [punchId, selfieVector, config.faceMatchThreshold, membershipId],
  );

  // A rejected punch no longer counts. If its day was already summarised, summarise it again.
  if (saved.rows[0]?.status === 'rejected') {
    await rollUpAroundPunch(membershipId, saved.rows[0].work_date);
  }
}

async function flagPunch(punchId: string, reason: string): Promise<void> {
  await pool.query(
    `UPDATE punches
        SET face_checked_at = now(),
            status = CASE WHEN status = 'accepted' THEN 'flagged' ELSE status END,
            flag_reason = CASE WHEN status = 'accepted' THEN $2 ELSE flag_reason END
      WHERE id = $1`,
    [punchId, reason],
  );
}

/**
 * Hourly job: score punches that were saved while the face service was
 * down. Stops at the first failure, since the service is evidently still
 * down and the next run will try again.
 */
export async function verifyUncheckedPunches(): Promise<void> {
  if (!isFaceServiceConfigured()) {
    return;
  }

  const unchecked = await pool.query<{ id: string }>(
    `SELECT id FROM punches
      WHERE selfie_path IS NOT NULL AND face_checked_at IS NULL
        AND server_time > now() - $1::interval
      ORDER BY server_time
      LIMIT $2`,
    [RETRY_WINDOW, MAX_PUNCHES_PER_RUN],
  );

  for (const punch of unchecked.rows) {
    const wasServiceReachable = await verifyPunchFace(punch.id);
    if (!wasServiceReachable) {
      return;
    }
  }
}
