import { Badge } from '@/components/ui/badge';
import { canManageOrganisation, type MemberRole, ROLE_LABELS } from '@/lib/roles';

type RoleBadgeProps = {
  role: MemberRole;
};

/** Role label, highlighted for admins and managers. */
export function RoleBadge({ role }: RoleBadgeProps) {
  return <Badge label={ROLE_LABELS[role]} tone={canManageOrganisation(role) ? 'primary' : 'neutral'} />;
}
