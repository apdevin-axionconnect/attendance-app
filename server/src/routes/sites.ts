import { Router } from 'express';
import type { PoolClient } from 'pg';

import { requireManager, requireMembership } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { readPathParam, readRequiredNumber, readRequiredText } from '../http/read-body.ts';
import { requireSession } from '../middleware/require-session.ts';

const MAX_SITE_NAME_LENGTH = 80;
/** Same limits as the check constraint on sites.radius_m in db/schema.sql. */
const MIN_RADIUS_M = 20;
const MAX_RADIUS_M = 5000;

export const sitesRouter = Router();

/** GET /api/sites lists every site in the organisation. Admins and managers only. */
sitesRouter.get('/sites', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const sites = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query(
      `SELECT s.id, s.name, s.latitude, s.longitude, s.radius_m, s.is_active,
              (SELECT count(*)::int FROM site_assignments a WHERE a.site_id = s.id) AS assigned_count
         FROM sites s
        WHERE s.org_id = $1
        ORDER BY s.name`,
      [me.org_id],
    );
    return result.rows;
  });

  res.json(sites);
});

/** GET /api/my-sites lists the active sites the caller is assigned to. */
sitesRouter.get('/my-sites', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const sites = await withUserContext(userId, async (client) => {
    const me = await requireMembership(client, userId);
    const result = await client.query(
      `SELECT s.id, s.name, s.latitude, s.longitude, s.radius_m
         FROM sites s
         JOIN site_assignments a ON a.site_id = s.id
        WHERE a.membership_id = $1 AND s.is_active
        ORDER BY s.name`,
      [me.id],
    );
    return result.rows;
  });

  res.json(sites);
});

/** POST /api/sites creates a site with a circular geofence. */
sitesRouter.post('/sites', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const name = readRequiredText(req.body, 'name', MAX_SITE_NAME_LENGTH);
  const latitude = readRequiredNumber(req.body, 'latitude', -90, 90);
  const longitude = readRequiredNumber(req.body, 'longitude', -180, 180);
  const radius = Math.round(readRequiredNumber(req.body, 'radius_m', MIN_RADIUS_M, MAX_RADIUS_M));

  const site = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const result = await client.query(
      `INSERT INTO sites (org_id, name, latitude, longitude, radius_m)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, latitude, longitude, radius_m, is_active`,
      [me.org_id, name, latitude, longitude, radius],
    );
    const newSite = result.rows[0];

    // Whoever creates a site is standing at it, so they are assigned to it
    // straight away. Without this a new admin would see "no site assigned"
    // on their own Home screen right after adding one.
    await client.query('INSERT INTO site_assignments (site_id, membership_id) VALUES ($1, $2)', [
      newSite.id,
      me.id,
    ]);
    return newSite;
  });

  res.status(201).json(site);
});

/**
 * GET /api/sites/:siteId returns one site and every active member of the
 * organisation, each marked as assigned to the site or not.
 */
sitesRouter.get('/sites/:siteId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;

  const detail = await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    const site = await findSiteInOrganisation(client, readPathParam(req.params.siteId), me.org_id);

    const members = await client.query(
      `SELECT m.id AS membership_id, p.full_name, m.role,
              EXISTS (SELECT 1 FROM site_assignments a
                       WHERE a.site_id = $1 AND a.membership_id = m.id) AS is_assigned
         FROM memberships m
         JOIN profiles p ON p.id = m.user_id
        WHERE m.org_id = $2 AND m.status = 'active'
        ORDER BY p.full_name`,
      [site.id, me.org_id],
    );
    return { ...site, members: members.rows };
  });

  res.json(detail);
});

/** PUT /api/sites/:siteId/members/:membershipId lets a member clock in at the site. */
sitesRouter.put('/sites/:siteId/members/:membershipId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const siteId = readPathParam(req.params.siteId);
  const membershipId = readPathParam(req.params.membershipId);

  await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    // Both the site and the member must belong to the caller's organisation.
    // Without these checks an admin could link their member to another
    // organisation's site.
    await findSiteInOrganisation(client, siteId, me.org_id);
    const member = await client.query('SELECT 1 FROM memberships WHERE id = $1 AND org_id = $2', [
      membershipId,
      me.org_id,
    ]);
    if (member.rowCount === 0) {
      throw new HttpError(404, 'Member not found.');
    }

    await client.query(
      `INSERT INTO site_assignments (site_id, membership_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [siteId, membershipId],
    );
  });

  res.json({ message: 'Member assigned to site.' });
});

/** DELETE /api/sites/:siteId/members/:membershipId removes that permission. */
sitesRouter.delete('/sites/:siteId/members/:membershipId', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const siteId = readPathParam(req.params.siteId);
  const membershipId = readPathParam(req.params.membershipId);

  await withUserContext(userId, async (client) => {
    const me = await requireManager(client, userId);
    await findSiteInOrganisation(client, siteId, me.org_id);
    await client.query('DELETE FROM site_assignments WHERE site_id = $1 AND membership_id = $2', [
      siteId,
      membershipId,
    ]);
  });

  res.json({ message: 'Member unassigned from site.' });
});

type SiteRow = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_m: number;
  is_active: boolean;
};

async function findSiteInOrganisation(client: PoolClient, siteId: string, orgId: string): Promise<SiteRow> {
  const result = await client.query<SiteRow>(
    `SELECT id, name, latitude, longitude, radius_m, is_active
       FROM sites WHERE id = $1 AND org_id = $2`,
    [siteId, orgId],
  );
  if (result.rowCount === 0) {
    throw new HttpError(404, 'Site not found.');
  }
  return result.rows[0];
}
