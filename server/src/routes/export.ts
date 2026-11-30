import { createHash, randomBytes } from 'node:crypto';

import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';

import { requireMembership } from '../db/memberships.ts';
import { pool, withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { readPathParam, readRequiredDate, readRequiredText } from '../http/read-body.ts';
import { exportApiLimit } from '../middleware/rate-limit.ts';
import { requireSession } from '../middleware/require-session.ts';

const KEY_PREFIX = 'att_';
const KEY_RANDOM_BYTES = 24;
const KEY_ENDING_LENGTH = 4;
const MAX_KEY_NAME_LENGTH = 60;
const MAX_KEYS_PER_ORGANISATION = 5;
const BEARER = 'Bearer ';
/** The longest period one export may cover. */
const MAX_EXPORT_DAYS = 92;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export const exportRouter = Router();

/** The fingerprint stored instead of the key. Two different keys never share one. */
function fingerprintOf(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/** Keys open the organisation's timesheets to another system, so only an admin handles them. */
async function requireAdminOrganisation(userId: string): Promise<{ orgId: string; membershipId: string }> {
  return withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    if (me.role !== 'admin') {
      throw new HttpError(403, 'Only an admin can manage export keys.');
    }
    return { orgId: me.org_id, membershipId: me.id };
  });
}

// ---------------------------------------------------------------------
// Managing keys (signed-in admin, from the app)
// ---------------------------------------------------------------------

/** GET /api/export-keys lists the organisation's keys. The keys themselves are never sent again. */
exportRouter.get('/export-keys', requireSession, async (_req, res) => {
  const { orgId } = await requireAdminOrganisation(res.locals.userId);
  const result = await pool.query(
    `SELECT id, name, key_ending, created_at, last_used_at
       FROM api_keys
      WHERE org_id = $1 AND revoked_at IS NULL
      ORDER BY created_at`,
    [orgId],
  );
  res.json(result.rows);
});

/**
 * POST /api/export-keys creates a key. Body: { name }
 * The answer holds the key. This is the only time it is ever shown.
 */
exportRouter.post('/export-keys', requireSession, async (req, res) => {
  const name = readRequiredText(req.body, 'name', MAX_KEY_NAME_LENGTH);
  const { orgId, membershipId } = await requireAdminOrganisation(res.locals.userId);

  const existing = await pool.query(
    'SELECT count(*)::int AS count FROM api_keys WHERE org_id = $1 AND revoked_at IS NULL',
    [orgId],
  );
  if (existing.rows[0].count >= MAX_KEYS_PER_ORGANISATION) {
    throw new HttpError(400, `An organisation can have at most ${MAX_KEYS_PER_ORGANISATION} keys. Switch one off first.`);
  }

  const key = KEY_PREFIX + randomBytes(KEY_RANDOM_BYTES).toString('hex');
  const created = await pool.query(
    `INSERT INTO api_keys (org_id, name, key_hash, key_ending, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, name, key_ending, created_at, last_used_at`,
    [orgId, name, fingerprintOf(key), key.slice(-KEY_ENDING_LENGTH), membershipId],
  );
  res.status(201).json({ ...created.rows[0], key });
});

/** DELETE /api/export-keys/:keyId switches a key off for good. */
exportRouter.delete('/export-keys/:keyId', requireSession, async (req, res) => {
  const keyId = readPathParam(req.params.keyId);
  const { orgId } = await requireAdminOrganisation(res.locals.userId);

  const result = await pool.query(
    `UPDATE api_keys SET revoked_at = now()
      WHERE id::text = $1 AND org_id = $2 AND revoked_at IS NULL`,
    [keyId, orgId],
  );
  if (result.rowCount === 0) {
    throw new HttpError(404, 'This key was not found.');
  }
  res.json({ message: 'The key is switched off.' });
});

// ---------------------------------------------------------------------
// The export itself (another system, identified by its key)
// ---------------------------------------------------------------------

/**
 * Checks the key sent as "Authorization: Bearer att_..." and notes which
 * organisation it belongs to. A missing, wrong or switched-off key all get
 * the same answer, so nothing is learned by guessing.
 */
async function requireExportKey(req: Request, res: Response, next: NextFunction) {
  const header = req.get('authorization') ?? '';
  const key = header.startsWith(BEARER) ? header.slice(BEARER.length).trim() : '';

  const found = key.startsWith(KEY_PREFIX)
    ? await pool.query<{ id: string; org_id: string }>(
        `UPDATE api_keys SET last_used_at = now()
          WHERE key_hash = $1 AND revoked_at IS NULL
          RETURNING id, org_id`,
        [fingerprintOf(key)],
      )
    : null;
  if (!found || found.rowCount === 0) {
    throw new HttpError(401, 'A valid export key is required.');
  }

  res.locals.exportOrgId = found.rows[0].org_id;
  // The rate limiter counts per "user"; here that is the key.
  res.locals.userId = `key:${found.rows[0].id}`;
  next();
}

/**
 * GET /api/v1/timesheets?from=YYYY-MM-DD&to=YYYY-MM-DD
 *
 * One line per person per closed day, both ends included: what kind of day
 * it was, first clock-in, last clock-out, and minutes worked and overtime.
 * This is the same daily summary the reports in the app are built from.
 *
 * It is read-only, and limited to the key's own organisation by the query
 * below (a key belongs to exactly one organisation).
 */
exportRouter.get('/v1/timesheets', requireExportKey, exportApiLimit, async (req, res) => {
  const from = readRequiredDate(req.query.from, 'from');
  const to = readRequiredDate(req.query.to, 'to');

  const dayCount = (Date.parse(to) - Date.parse(from)) / MILLISECONDS_PER_DAY + 1;
  if (dayCount < 1) {
    throw new HttpError(400, '"to" cannot be before "from".');
  }
  if (dayCount > MAX_EXPORT_DAYS) {
    throw new HttpError(400, `One export can cover at most ${MAX_EXPORT_DAYS} days.`);
  }

  const result = await pool.query(
    `SELECT m.id AS member_id, m.employee_code, p.full_name,
            to_char(d.work_date, 'YYYY-MM-DD') AS work_date,
            d.status, d.first_in, d.last_out, d.worked_minutes, d.overtime_minutes
       FROM attendance_days d
       JOIN memberships m ON m.id = d.membership_id
       JOIN profiles p ON p.id = m.user_id
      WHERE d.org_id = $1
        AND d.work_date >= $2::date
        AND d.work_date <= $3::date
      ORDER BY d.work_date, p.full_name`,
    [res.locals.exportOrgId, from, to],
  );
  res.json({ from, to, days: result.rows });
});
