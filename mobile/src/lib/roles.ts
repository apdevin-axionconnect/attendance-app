/**
 * Roles inside an organisation. The same three values exist in the
 * database (enum member_role) and on the server.
 *
 * The app uses the role only to decide what to SHOW. What a user is
 * allowed to DO is always checked again by the server and the database.
 */

export type MemberRole = 'admin' | 'manager' | 'staff';
export type MemberStatus = 'active' | 'removed';

export const MEMBER_ROLES: readonly MemberRole[] = ['staff', 'manager', 'admin'];

export const ROLE_LABELS: Record<MemberRole, string> = {
  admin: 'Admin',
  manager: 'Manager',
  staff: 'Staff',
};

export const ROLE_DESCRIPTIONS: Record<MemberRole, string> = {
  admin: 'Full control, including changing roles',
  manager: 'Can see the team and manage attendance',
  staff: 'Can clock in and see their own attendance',
};

/** Admins and managers see the Team tab. */
export function canManageOrganisation(role: MemberRole): boolean {
  return role === 'admin' || role === 'manager';
}
