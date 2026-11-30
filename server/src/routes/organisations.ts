import { Router } from 'express';
import pg from 'pg';

import { canManageOrganisation, findCurrentMembership, requireManager, requireMembership } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { readOptionalText, readRequiredChoice, readRequiredNumber, readRequiredText } from '../http/read-body.ts';
import { createOrganisationLimit, generalLimit, joinLimit } from '../middleware/rate-limit.ts';
import { requireSession } from '../middleware/require-session.ts';

const MAX_ORGANISATION_NAME_LENGTH = 80;
const MAX_INVITE_CODE_LENGTH = 20;
const MAX_TIMEZONE_LENGTH = 64;
/** Used when an older version of the app does not send a timezone. */
const DEFAULT_TIMEZONE = 'Asia/Kolkata';
/** Postgres error code rotate_invite_code raises when the caller is not an admin. */
const INSUFFICIENT_PRIVILEGE = '42501';

/** Error codes raised by join_organisation (db/migrations/002_organisation_invites.sql). */
const INVALID_INVITE_CODE = 'AT001';
const REMOVED_FROM_ORGANISATION = 'AT002';

export const organisationsRouter = Router();

/**
 * GET /api/membership returns the caller's organisation and role, or null.
 * The invite code is included only for admins and managers.
 */
organisationsRouter.get('/membership', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const membership = await withUserContext(userId, (client) => findCurrentMembership(client, userId));
  if (!membership) {
    res.json(null);
    return;
  }

  const inviteCode = canManageOrganisation(membership.role) ? membership.invite_code : null;
  res.json({ ...membership, invite_code: inviteCode });
});

/**
 * POST /api/organisations creates an organisation and makes the caller its admin.
 * Body: { name, timezone? } where timezone is an IANA name such as "Asia/Kolkata".
 *
 * The timezone matters: "today", late arrivals and the nightly roll-up are
 * all worked out in the organisation's own time, not the server's.
 */
organisationsRouter.post('/organisations', requireSession, createOrganisationLimit, async (req, res) => {
  const userId: string = res.locals.userId;
  const name = readRequiredText(req.body, 'name', MAX_ORGANISATION_NAME_LENGTH);
  const timezone = readOptionalText(req.body, 'timezone', MAX_TIMEZONE_LENGTH) ?? DEFAULT_TIMEZONE;

  await withUserContext(userId, async (client) => {
    // Postgres keeps the list of real timezone names. An invented one would
    // make every date calculation for this organisation fail later.
    const known = await client.query('SELECT 1 FROM pg_timezone_names WHERE name = $1', [timezone]);
    if (known.rowCount === 0) {
      throw new HttpError(400, 'That timezone is not recognised.');
    }
    await client.query('SELECT create_organisation(p_name => $1, p_timezone => $2)', [name, timezone]);
  });
  res.status(201).json({ message: 'Organisation created.' });
});

const FACE_MISMATCH_ACTIONS = ['flag', 'reject'] as const;
const RULE_COLUMNS = 'half_day_percent, overtime_grace_minutes, face_mismatch_action';

/** GET /api/organisations/rules returns the organisation's attendance rules. Admins and managers. */
organisationsRouter.get('/organisations/rules', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const rules = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query(`SELECT ${RULE_COLUMNS} FROM organisations WHERE id = $1`, [me.org_id]);
    return result.rows[0];
  });
  res.json(rules);
});

/**
 * PUT /api/organisations/rules sets the attendance rules. Admins only.
 * Body: { half_day_percent: 10-90, overtime_grace_minutes: 0-120, face_mismatch_action: 'flag' | 'reject' }
 *
 * The new rules apply to days summarised from now on. Days already closed
 * keep their figures until someone taps "Update figures now" for that month.
 */
organisationsRouter.put('/organisations/rules', requireSession, generalLimit, async (req, res) => {
  const userId: string = res.locals.userId;
  const halfDayPercent = readRequiredNumber(req.body, 'half_day_percent', 10, 90);
  const overtimeGraceMinutes = readRequiredNumber(req.body, 'overtime_grace_minutes', 0, 120);
  const faceMismatchAction = readRequiredChoice(req.body, 'face_mismatch_action', FACE_MISMATCH_ACTIONS);

  const rules = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    // Managers can read the rules, but changing how everyone's day is judged is the admin's call.
    if (me.role !== 'admin') {
      throw new HttpError(403, 'Only an admin can change the attendance rules.');
    }
    const result = await client.query(
      `UPDATE organisations
          SET half_day_percent = $2, overtime_grace_minutes = $3, face_mismatch_action = $4
        WHERE id = $1
        RETURNING ${RULE_COLUMNS}`,
      [me.org_id, Math.round(halfDayPercent), Math.round(overtimeGraceMinutes), faceMismatchAction],
    );
    return result.rows[0];
  });
  res.json(rules);
});

/**
 * POST /api/organisations/invite-code replaces the invite code with a new
 * one, so the old code stops working. Admins only (checked in the database
 * function). Use it after removing someone who knows the code.
 */
organisationsRouter.post('/organisations/invite-code', requireSession, generalLimit, async (_req, res) => {
  const userId: string = res.locals.userId;

  try {
    const inviteCode = await withUserContext(userId, async (client) => {
      const me = await requireMembership(client, userId);
      const result = await client.query<{ code: string }>('SELECT rotate_invite_code($1) AS code', [me.org_id]);
      return result.rows[0].code;
    });
    res.json({ invite_code: inviteCode });
  } catch (error) {
    if (error instanceof pg.DatabaseError && error.code === INSUFFICIENT_PRIVILEGE) {
      throw new HttpError(403, 'Only admins can change the invite code.');
    }
    throw error;
  }
});

/** POST /api/organisations/join adds the caller as staff, using an invite code. */
organisationsRouter.post('/organisations/join', requireSession, joinLimit, async (req, res) => {
  const userId: string = res.locals.userId;
  const code = readRequiredText(req.body, 'code', MAX_INVITE_CODE_LENGTH);

  try {
    await withUserContext(userId, (client) =>
      client.query('SELECT join_organisation(p_code => $1)', [code]),
    );
  } catch (error) {
    throw describeJoinError(error);
  }
  res.status(201).json({ message: 'Joined organisation.' });
});

/** Turns the database's error codes into messages a person can act on. */
function describeJoinError(error: unknown): unknown {
  if (!(error instanceof pg.DatabaseError)) {
    return error;
  }
  if (error.code === INVALID_INVITE_CODE) {
    return new HttpError(404, "That code doesn't match any organisation. Check it and try again.");
  }
  if (error.code === REMOVED_FROM_ORGANISATION) {
    return new HttpError(403, 'You were removed from this organisation. Ask an admin to restore you.');
  }
  return error;
}
