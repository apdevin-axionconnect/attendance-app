import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { useMembership } from '@/lib/membership-context';
import { canManageOrganisation } from '@/lib/roles';
import { colors } from '@/theme/tokens';

type IoniconName = keyof typeof Ionicons.glyphMap;

/** Builds the icon function a tab needs from an icon name. */
function tabIcon(name: IoniconName) {
  return function TabIcon({ focused, size }: { focused: boolean; size: number }) {
    return <Ionicons name={name} size={size} color={focused ? colors.primary : colors.textMuted} />;
  };
}

/**
 * Bottom tabs. Everyone gets Home and Profile. The Manage tab is shown only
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
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home-outline') }} />

      <Tabs.Screen name="leave" options={{ title: 'Leave', tabBarIcon: tabIcon('calendar-outline') }} />

      <Tabs.Protected guard={canManage}>
        <Tabs.Screen name="live" options={{ title: 'Live', tabBarIcon: tabIcon('pulse-outline') }} />
        <Tabs.Screen name="manage" options={{ title: 'Manage', tabBarIcon: tabIcon('settings-outline') }} />
      </Tabs.Protected>

      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: tabIcon('person-outline') }} />
    </Tabs>
  );
}
