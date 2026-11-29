import type { PoolClient } from 'pg';

import { HttpError } from '../http/http-error.ts';

export const MEMBER_ROLES = ['admin', 'manager', 'staff'] as const;
export const MEMBER_STATUSES = ['active', 'removed'] as const;

export type MemberRole = (typeof MEMBER_ROLES)[number];

export type CurrentMembership = {
  id: string;
  org_id: string;
  org_name: string;
  /** IANA timezone of the organisation, for example "Asia/Kolkata". */
  timezone: string;
  role: MemberRole;
  invite_code: string;
};

/** Admins and managers run the organisation; staff only use it. */
export function canManageOrganisation(role: MemberRole): boolean {
  return role === 'admin' || role === 'manager';
}

/**
 * The organisation the user is currently working in, or null if they have
 * not created or joined one yet (or were removed).
 *
 * shortcut: a user in several organisations always gets the one they joined
 * first; add an organisation switcher when someone needs more than one.
 */
export async function findCurrentMembership(
  client: PoolClient,
  userId: string,
): Promise<CurrentMembership | null> {
  const result = await client.query<CurrentMembership>(
    `SELECT m.id, m.org_id, m.role, o.name AS org_name, o.timezone, o.invite_code
       FROM memberships m
       JOIN organisations o ON o.id = m.org_id
      WHERE m.user_id = $1 AND m.status = 'active'
      ORDER BY m.joined_at
      LIMIT 1`,
    [userId],
  );
  return result.rows[0] ?? null;
}

/** The caller's membership, or a 403 error if they are not in an organisation. */
export async function requireMembership(client: PoolClient, userId: string): Promise<CurrentMembership> {
  const membership = await findCurrentMembership(client, userId);
  if (!membership) {
    throw new HttpError(403, 'Join or create an organisation first.');
  }
  return membership;
}

/** Like requireMembership, but the caller must also be an admin or manager. */
export async function requireManager(client: PoolClient, userId: string): Promise<CurrentMembership> {
  const membership = await requireMembership(client, userId);
  if (!canManageOrganisation(membership.role)) {
    throw new HttpError(403, 'Only admins and managers can do this.');
  }
  return membership;
}
