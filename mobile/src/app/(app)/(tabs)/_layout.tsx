import { Tabs } from 'expo-router';

import { FloatingTabBar } from '@/components/floating-tab-bar';
import { useMembership } from '@/lib/membership-context';
import { canManageOrganisation } from '@/lib/roles';
import { colors } from '@/theme/tokens';

/**
 * Bottom tabs, drawn by FloatingTabBar. Everyone gets Home, Leave and Profile. The Manage tab is shown only
 * to admins and managers.
 *
 * Hiding the tab is for a tidy interface, not for security: a staff
 * account that somehow called the team API would still be refused by the
 * server (see server/src/routes/members.ts).
 */
export default function TabsLayout() {
  const { membership } = useMembership();

  // The user was just removed from the organisation. Render nothing for the
  // moment it takes the guard in app/(app)/_layout.tsx to show the welcome screen.
  if (!membership) {
    return null;
  }

  const canManage = canManageOrganisation(membership.role);

  return (
    <Tabs tabBar={(props) => <FloatingTabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="leave" options={{ title: 'Leave' }} />

      <Tabs.Protected guard={canManage}>
        <Tabs.Screen name="live" options={{ title: 'Live' }} />
        <Tabs.Screen name="manage" options={{ title: 'Manage' }} />
      </Tabs.Protected>

      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
