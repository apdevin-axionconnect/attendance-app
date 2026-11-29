import { Router } from 'express';
import pg from 'pg';

import { canManageOrganisation, findCurrentMembership } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { readRequiredText } from '../http/read-body.ts';
import { requireSession } from '../middleware/require-session.ts';

const MAX_ORGANISATION_NAME_LENGTH = 80;
const MAX_INVITE_CODE_LENGTH = 20;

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

/** POST /api/organisations creates an organisation and makes the caller its admin. */
organisationsRouter.post('/organisations', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const name = readRequiredText(req.body, 'name', MAX_ORGANISATION_NAME_LENGTH);

  await withUserContext(userId, (client) =>
    client.query('SELECT create_organisation(p_name => $1)', [name]),
  );
  res.status(201).json({ message: 'Organisation created.' });
});

/** POST /api/organisations/join adds the caller as staff, using an invite code. */
organisationsRouter.post('/organisations/join', requireSession, async (req, res) => {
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
