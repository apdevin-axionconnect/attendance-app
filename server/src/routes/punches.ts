import express, { Router } from 'express';
import pg from 'pg';

import { requireMembership } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { verifyPunchFace } from '../face/verify-punch.ts';
import { HttpError } from '../http/http-error.ts';
import {
  readBoolean,
  readOptionalNumber,
  readPathParam,
  readRequiredChoice,
  readRequiredNumber,
  readRequiredText,
} from '../http/read-body.ts';
import { requireSession } from '../middleware/require-session.ts';
import { publishPunchChanged } from '../realtime/punch-events.ts';

const PUNCH_TYPES = ['in', 'out', 'break_start', 'break_end'] as const;

/** A compressed selfie is about 50 KB. Anything near this limit is not a selfie. */
const MAX_SELFIE_SIZE = '1mb';
const MAX_TEXT_LENGTH = 64;

/** Postgres error code clock_punch raises when the site is not assigned to the caller. */
const INSUFFICIENT_PRIVILEGE = '42501';

/** The columns of a punch the phone is allowed to see. */
export const PUNCH_COLUMNS = `id, client_event_id, type, status, flag_reason, punched_at, device_time,
  server_time, is_offline, distance_m, site_id, membership_id, selfie_path IS NOT NULL AS has_selfie`;

export const punchesRouter = Router();

/**
 * PUT /api/selfies/:clientEventId stores the selfie for one punch.
 * The body is the JPEG itself. Uploading the same selfie twice is harmless,
 * which lets the phone retry safely after a dropped connection.
 */
punchesRouter.put(
  '/selfies/:clientEventId',
  requireSession,
  express.raw({ type: 'image/jpeg', limit: MAX_SELFIE_SIZE }),
  async (req, res) => {
    const userId: string = res.locals.userId;
    const clientEventId = readPathParam(req.params.clientEventId);
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(400, 'Send the selfie as a JPEG image.');
    }

    await withUserContext(userId, async (client) => {
      const me = await requireMembership(client, userId);
      // The server builds the path, so nobody can write into another person's folder.
      await client.query(
        `INSERT INTO selfies (path, org_id, membership_id, client_event_id, content)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (path) DO NOTHING`,
        [selfiePath(me.org_id, me.id, clientEventId), me.org_id, me.id, clientEventId, req.body],
      );
    });

    res.status(201).json({ message: 'Selfie stored.' });
  },
);

/**
 * POST /api/punches records a clock event. The phone sends what it measured;
 * the database function clock_punch decides the distance, the status and the
 * server time. Sending the same client_event_id again returns the first punch.
 */
punchesRouter.post('/punches', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const siteId = readRequiredText(req.body, 'site_id', MAX_TEXT_LENGTH);
  const type = readRequiredChoice(req.body, 'type', PUNCH_TYPES);
  const clientEventId = readRequiredText(req.body, 'client_event_id', MAX_TEXT_LENGTH);
  const deviceTime = readRequiredText(req.body, 'device_time', MAX_TEXT_LENGTH);
  const latitude = readRequiredNumber(req.body, 'latitude', -90, 90);
  const longitude = readRequiredNumber(req.body, 'longitude', -180, 180);
  const accuracy = readOptionalNumber(req.body, 'accuracy_m', 0, 1_000_000);
  const isMock = readBoolean(req.body, 'is_mock', false);
  const isOffline = readBoolean(req.body, 'is_offline', false);

  try {
    const punch = await withUserContext(userId, async (client) => {
      const me = await requireMembership(client, userId);

      // Only link a selfie that was really uploaded for this punch.
      const path = selfiePath(me.org_id, me.id, clientEventId);
      const selfie = await client.query('SELECT 1 FROM selfies WHERE path = $1', [path]);
      const storedSelfiePath = selfie.rowCount === 0 ? null : path;

      await client.query(
        `SELECT clock_punch(
           p_membership => $1, p_site => $2, p_type => $3, p_client_event_id => $4,
           p_device_time => $5, p_latitude => $6, p_longitude => $7, p_accuracy_m => $8,
           p_is_mock => $9, p_is_offline => $10, p_selfie_path => $11)`,
        [me.id, siteId, type, clientEventId, deviceTime, latitude, longitude, accuracy, isMock, isOffline, storedSelfiePath],
      );
      const saved = await client.query(
        `SELECT ${PUNCH_COLUMNS}, org_id FROM punches WHERE membership_id = $1 AND client_event_id = $2`,
        [me.id, clientEventId],
      );
      return saved.rows[0];
    });

    publishPunchChanged(punch.org_id);
    res.status(201).json(punch);

    // The answer has already been sent. The face check runs afterwards, so
    // a slow or broken face service can never delay or block clocking in.
    if (punch.has_selfie) {
      verifyPunchFace(punch.id).catch((error) => console.error('Face check failed:', error));
    }
  } catch (error) {
    if (error instanceof pg.DatabaseError && error.code === INSUFFICIENT_PRIVILEGE) {
      throw new HttpError(403, 'You are not assigned to this site. Ask your admin.');
    }
    throw error;
  }
});

/** GET /api/punches/today lists the caller's punches for today, oldest first. */
punchesRouter.get('/punches/today', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const punches = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    // "Today" is the calendar day in the organisation's own timezone.
    const result = await client.query(
      `SELECT ${PUNCH_COLUMNS}
         FROM punches
        WHERE membership_id = $1
          AND (punched_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date
        ORDER BY punched_at`,
      [me.id, me.timezone],
    );
    return result.rows;
  });

  res.json(punches);
});

/**
 * GET /api/punches/:punchId/selfie returns the photo for one punch.
 * Row-level security decides who gets it: the person in the photo, or an
 * admin of their organisation. Everyone else gets "not found".
 */
punchesRouter.get('/punches/:punchId/selfie', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const punchId = readPathParam(req.params.punchId);

  const content = await withUserContext(userId, async (client) => {
    const result = await client.query<{ content: Buffer }>(
      `SELECT s.content
         FROM punches p
         JOIN selfies s ON s.path = p.selfie_path
        WHERE p.id = $1`,
      [punchId],
    );
    return result.rows[0]?.content;
  });

  if (!content) {
    throw new HttpError(404, 'Selfie not found.');
  }
  // "private": the phone may cache it briefly, shared proxies may not.
  res.set('Cache-Control', 'private, max-age=60').type('image/jpeg').send(content);
});

function selfiePath(orgId: string, membershipId: string, clientEventId: string): string {
  return `${orgId}/${membershipId}/${clientEventId}.jpg`;
}
