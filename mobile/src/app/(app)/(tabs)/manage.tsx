import { Ionicons } from '@expo/vector-icons';
import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { ListRow } from '@/components/ui/list-row';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { useCurrentMembership } from '@/lib/membership-context';
import { colors, spacing } from '@/theme/tokens';

type ManageLink = {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  href: Href;
  /** Shown to admins only, not to managers. */
  adminOnly?: boolean;
};

const MANAGE_LINKS: ManageLink[] = [
  { title: 'Team', subtitle: 'Invite code, members and roles', icon: 'people-outline', href: '/team' },
  { title: 'Sites', subtitle: 'Work locations and who clocks in there', icon: 'location-outline', href: '/sites' },
  { title: 'Shifts', subtitle: 'Working hours and who is on them', icon: 'time-outline', href: '/shifts' },
  { title: 'Reports', subtitle: 'Monthly attendance and CSV export', icon: 'bar-chart-outline', href: '/reports' },
  { title: 'Leave requests', subtitle: 'Approve or reject time off', icon: 'calendar-outline', href: '/leave-approvals' },
  {
    title: 'Correction requests',
    subtitle: 'Add a punch someone missed',
    icon: 'create-outline',
    href: '/correction-approvals',
  },
  {
    title: 'Contractors',
    subtitle: 'Agencies, their people and headcount limits',
    icon: 'briefcase-outline',
    href: '/contractors',
  },
  {
    title: 'Attendance rules',
    subtitle: 'Half days, overtime and face mismatches',
    icon: 'options-outline',
    href: '/attendance-rules',
    adminOnly: true,
  },
  {
    title: 'Export keys',
    subtitle: 'Let payroll read the timesheets',
    icon: 'key-outline',
    href: '/export-keys',
    adminOnly: true,
  },
];

/** Admin and manager tab: one menu for everything that sets up the organisation. */
export default function ManageScreen() {
  const membership = useCurrentMembership();

  return (
    <Screen hasTabBar>
      <View style={styles.header}>
        <ScreenTitle title="Manage" subtitle={membership.org_name} />
      </View>

      <Card>
        {MANAGE_LINKS.filter((link) => !link.adminOnly || membership.role === 'admin').map((link) => (
          <ListRow
            key={link.title}
            title={link.title}
            subtitle={link.subtitle}
            leading={<Ionicons name={link.icon} size={24} color={colors.primary} />}
            onPress={() => router.push(link.href)}
          />
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginTop: spacing.lg,
  },
});
