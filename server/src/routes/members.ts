import { Router } from 'express';

import {
  canManageOrganisation,
  findCurrentMembership,
  MEMBER_ROLES,
  MEMBER_STATUSES,
} from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { readOptionalChoice, readPathParam } from '../http/read-body.ts';
import { requireSession } from '../middleware/require-session.ts';

export const membersRouter = Router();

/** GET /api/members lists everyone in the caller's organisation. Admins and managers only. */
membersRouter.get('/members', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const members = await withUserContext(userId, async (client) => {
    const me = await findCurrentMembership(client, userId);
    if (!me || !canManageOrganisation(me.role)) {
      throw new HttpError(403, 'Only admins can see the member list.');
    }

    // Row-level security already limits this to the caller's organisation;
    // the org_id filter makes the intent obvious to the reader.
    const result = await client.query(
      `SELECT m.id, m.role, m.status, m.joined_at, p.full_name, m.device_id IS NOT NULL AS has_phone
         FROM memberships m
         JOIN profiles p ON p.id = m.user_id
        WHERE m.org_id = $1
        ORDER BY p.full_name`,
      [me.org_id],
    );
    return result.rows;
  });

  res.json(members);
});

/**
 * PATCH /api/members/:membershipId changes a member's role or status.
 * Body: { role?: 'admin' | 'manager' | 'staff', status?: 'active' | 'removed' }
 */
membersRouter.patch('/members/:membershipId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const membershipId = readPathParam(req.params.membershipId);
  const newRole = readOptionalChoice(req.body, 'role', MEMBER_ROLES);
  const newStatus = readOptionalChoice(req.body, 'status', MEMBER_STATUSES);

  if (!newRole && !newStatus) {
    throw new HttpError(400, 'Send a "role" or a "status" to change.');
  }

  await withUserContext(userId, async (client) => {
    const me = await findCurrentMembership(client, userId);
    if (!me || me.role !== 'admin') {
      throw new HttpError(403, 'Only admins can change members.');
    }
    // Nobody can demote or remove themselves, so an organisation can never
    // end up without an admin.
    // Compared in lower case: Postgres treats the same id in capitals as equal,
    // so a plain text comparison could be side-stepped.
    if (membershipId.toLowerCase() === me.id) {
      throw new HttpError(400, "You can't change your own role or remove yourself.");
    }

    const result = await client.query(
      `UPDATE memberships
          SET role = COALESCE($1, role), status = COALESCE($2, status)
        WHERE id = $3 AND org_id = $4 AND id <> $5`,
      [newRole, newStatus, membershipId, me.org_id, me.id],
    );
    if (result.rowCount === 0) {
      throw new HttpError(404, 'Member not found.');
    }

    // Someone who leaves the organisation should not leave their face data
    // behind. Admins are allowed to delete enrolments (policy face_manage).
    if (newStatus === 'removed') {
      await client.query('DELETE FROM face_enrolments WHERE membership_id = $1', [membershipId]);
    }
  });

  res.json({ message: 'Member updated.' });
});

/**
 * POST /api/members/:membershipId/reset-phone forgets the phone a member
 * punches from, so the next phone they use becomes theirs. For when someone
 * gets a new phone. Admins and managers.
 */
membersRouter.post('/members/:membershipId/reset-phone', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const membershipId = readPathParam(req.params.membershipId);

  const wasReset = await withUserContext(userId, async (client) => {
    const me = await findCurrentMembership(client, userId);
    if (!me || !canManageOrganisation(me.role)) {
      throw new HttpError(403, 'Only admins and managers can reset a phone.');
    }
    // The member must be in the caller's own organisation; the database function checks again.
    const result = await client.query<{ was_reset: boolean }>(
      `SELECT reset_member_device(m.id) AS was_reset FROM memberships m WHERE m.id::text = $1 AND m.org_id = $2`,
      [membershipId, me.org_id],
    );
    return result.rows[0]?.was_reset === true;
  });

  if (!wasReset) {
    throw new HttpError(404, 'This member was not found.');
  }
  res.json({ message: 'The next phone they clock in from will become theirs.' });
});
