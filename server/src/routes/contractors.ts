import { Router } from 'express';
import pg from 'pg';

import { requireManager } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { readOptionalNumber, readPathParam, readRequiredText } from '../http/read-body.ts';
import { requireSession } from '../middleware/require-session.ts';

const MAX_CONTRACTOR_NAME_LENGTH = 80;
const MAX_HEADCOUNT = 100_000;
/** Postgres error code for breaking a unique constraint, here unique (org_id, name). */
const UNIQUE_VIOLATION = '23505';
/** Error codes raised by set_member_contractor (db/migrations/012_contractors.sql). */
const NOT_FOUND = 'AT020';
const HEADCOUNT_REACHED = 'AT021';

export const contractorsRouter = Router();

/** GET /api/contractors lists the organisation's contractors with how many active people each has. */
contractorsRouter.get('/contractors', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const contractors = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query(
      `SELECT c.id, c.name, c.headcount_limit,
              (SELECT count(*)::int FROM memberships m
                WHERE m.contractor_id = c.id AND m.status = 'active') AS headcount
         FROM contractors c
        WHERE c.org_id = $1
        ORDER BY c.name`,
      [me.org_id],
    );
    return result.rows;
  });
  res.json(contractors);
});

/** POST /api/contractors adds a contractor. Body: { name, headcount_limit? } */
contractorsRouter.post('/contractors', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const name = readRequiredText(req.body, 'name', MAX_CONTRACTOR_NAME_LENGTH);
  const headcountLimit = readOptionalNumber(req.body, 'headcount_limit', 1, MAX_HEADCOUNT);

  const created = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    try {
      const result = await client.query(
        `INSERT INTO contractors (org_id, name, headcount_limit) VALUES ($1, $2, $3)
         RETURNING id, name, headcount_limit, 0 AS headcount`,
        [me.org_id, name, headcountLimit === null ? null : Math.round(headcountLimit)],
      );
      return result.rows[0];
    } catch (error) {
      if (error instanceof pg.DatabaseError && error.code === UNIQUE_VIOLATION) {
        throw new HttpError(409, 'There is already a contractor with that name.');
      }
      throw error;
    }
  });
  res.status(201).json(created);
});

/**
 * GET /api/contractors/:contractorId returns one contractor and every active
 * member of the organisation, each marked as this contractor's person or not.
 */
contractorsRouter.get('/contractors/:contractorId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const contractorId = readPathParam(req.params.contractorId);

  const detail = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const contractor = await client.query(
      'SELECT id, name, headcount_limit FROM contractors WHERE id::text = $1 AND org_id = $2',
      [contractorId, me.org_id],
    );
    if (contractor.rowCount === 0) {
      throw new HttpError(404, 'Contractor not found.');
    }
    const members = await client.query(
      `SELECT m.id AS membership_id, p.full_name, m.role,
              COALESCE(m.contractor_id::text = $2, false) AS is_assigned
         FROM memberships m
         JOIN profiles p ON p.id = m.user_id
        WHERE m.org_id = $1 AND m.status = 'active'
        ORDER BY p.full_name`,
      [me.org_id, contractorId],
    );
    return { ...contractor.rows[0], members: members.rows };
  });
  res.json(detail);
});

/**
 * DELETE /api/contractors/:contractorId removes a contractor. Its people
 * stay in the organisation and become its own employees again.
 */
contractorsRouter.delete('/contractors/:contractorId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const contractorId = readPathParam(req.params.contractorId);

  await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query('DELETE FROM contractors WHERE id::text = $1 AND org_id = $2', [
      contractorId,
      me.org_id,
    ]);
    if (result.rowCount === 0) {
      throw new HttpError(404, 'Contractor not found.');
    }
  });
  res.json({ message: 'Contractor removed.' });
});

/** Runs set_member_contractor and turns its error codes into plain answers. */
async function setContractor(userId: string, membershipId: string, contractorId: string | null): Promise<void> {
  await withUserContext(userId, async (client) => {
    await requireManager(client, userId);
    try {
      await client.query('SELECT set_member_contractor($1::uuid, $2::uuid)', [membershipId, contractorId]);
    } catch (error) {
      if (error instanceof pg.DatabaseError && error.code === NOT_FOUND) {
        throw new HttpError(404, 'Member or contractor not found.');
      }
      if (error instanceof pg.DatabaseError && error.code === HEADCOUNT_REACHED) {
        throw new HttpError(409, 'This contractor is at its headcount limit. Raise the limit or take someone off first.');
      }
      throw error;
    }
  });
}

/** PUT /api/contractors/:contractorId/members/:membershipId marks a member as this contractor's person. */
contractorsRouter.put('/contractors/:contractorId/members/:membershipId', requireSession, async (req, res) => {
  await setContractor(
    res.locals.userId,
    readPathParam(req.params.membershipId),
    readPathParam(req.params.contractorId),
  );
  res.json({ message: 'Member added to contractor.' });
});

/** DELETE /api/contractors/:contractorId/members/:membershipId makes the member the organisation's own again. */
contractorsRouter.delete('/contractors/:contractorId/members/:membershipId', requireSession, async (req, res) => {
  await setContractor(res.locals.userId, readPathParam(req.params.membershipId), null);
  res.json({ message: 'Member taken off contractor.' });
});
