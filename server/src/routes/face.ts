import express, { Router } from 'express';

import { requireMembership } from '../db/memberships.ts';
import { pool, withUserContext } from '../db/pool.ts';
import {
  embedFace,
  FaceServiceUnavailableError,
  NoFaceFoundError,
  UnreadableImageError,
} from '../face/face-service-client.ts';
import { HttpError } from '../http/http-error.ts';
import { faceEnrolLimit } from '../middleware/rate-limit.ts';
import { requireSession } from '../middleware/require-session.ts';

const MAX_PHOTO_SIZE = '1mb';

export const faceRouter = Router();

/** GET /api/face tells the caller whether they have enrolled their face, and when they consented. */
faceRouter.get('/face', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const enrolment = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    // Row-level security lets a member see only their own enrolment row.
    const result = await client.query<{ consent_at: string }>(
      'SELECT consent_at FROM face_enrolments WHERE membership_id = $1 AND is_active',
      [me.id],
    );
    return result.rows[0];
  });

  res.json({ is_enrolled: enrolment !== undefined, consent_at: enrolment?.consent_at ?? null });
});

/**
 * POST /api/face/enrol?consent=yes enrols the caller's face.
 * The body is the enrolment photo as a JPEG.
 *
 * Only the embedding (128 numbers) is stored. The photo is held in memory
 * for the length of this request and is never written anywhere, which is
 * the "delete the enrolment photo" step of the exercise.
 */
faceRouter.post(
  '/face/enrol',
  requireSession,
  faceEnrolLimit,
  express.raw({ type: 'image/jpeg', limit: MAX_PHOTO_SIZE }),
  async (req, res) => {
    const userId: string = res.locals.userId;
    // Consent must be given explicitly with every enrolment; it is never assumed.
    if (req.query.consent !== 'yes') {
      throw new HttpError(400, 'Consent is required to enrol your face.');
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(400, 'Send the photo as a JPEG image.');
    }

    const membershipId = await withUserContext(userId, async (client) => (await requireMembership(client, userId)).id);

    let face;
    try {
      face = await embedFace(req.body);
    } catch (error) {
      if (error instanceof NoFaceFoundError || error instanceof UnreadableImageError) {
        throw new HttpError(422, 'We could not see a face in that photo. Try again in better light.');
      }
      if (error instanceof FaceServiceUnavailableError) {
        throw new HttpError(503, 'Face verification is not available right now. Please try again later.');
      }
      throw error;
    }

    // Written with the server's own role: users have no permission to write
    // embeddings, so nobody can enrol a face for someone else.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // One enrolment per member. Enrolling again replaces the old one.
      await client.query('DELETE FROM face_enrolments WHERE membership_id = $1', [membershipId]);
      await client.query(
        `INSERT INTO face_enrolments (membership_id, embedding, model_version, consent_at)
         VALUES ($1, $2::vector, $3, now())`,
        [membershipId, face.vector, face.modelVersion],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    res.status(201).json({ message: 'Face enrolled.' });
  },
);

/** DELETE /api/face withdraws consent: the caller's embedding is deleted. */
faceRouter.delete('/face', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const membershipId = await withUserContext(userId, async (client) => (await requireMembership(client, userId)).id);
  await pool.query('DELETE FROM face_enrolments WHERE membership_id = $1', [membershipId]);

  res.json({ message: 'Face data deleted.' });
});
