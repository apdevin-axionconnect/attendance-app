import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { RoleBadge } from '@/components/role-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { authClient } from '@/lib/auth-client';
import { useCurrentMembership, useMembership } from '@/lib/membership-context';
import { canManageOrganisation } from '@/lib/roles';
import { spacing, typography } from '@/theme/tokens';

export default function HomeScreen() {
  const { data: session } = authClient.useSession();
  const membership = useCurrentMembership();
  const { reloadMembership } = useMembership();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const firstName = session?.user.name.split(' ')[0] ?? '';

  // Pull down to pick up a role change made by an admin.
  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      await reloadMembership();
    } catch {
      // Nothing to show: the screen keeps the membership it already has.
    }
    setIsRefreshing(false);
  }

  return (
    <Screen hasTabBar isRefreshing={isRefreshing} onRefresh={handleRefresh}>
      <View style={styles.header}>
        <Text style={typography.bodyMuted}>Hello,</Text>
        <Text style={typography.title} accessibilityRole="header">
          {firstName}
        </Text>
      </View>

      <Card>
        <Text style={typography.caption}>Your organisation</Text>
        <Text style={typography.heading}>{membership.org_name}</Text>
        <RoleBadge role={membership.role} />
      </Card>

      {canManageOrganisation(membership.role) && (
        <Card>
          <Text style={typography.heading}>Invite your team</Text>
          <Text style={typography.bodyMuted}>
            Share your invite code so staff can join {membership.org_name}.
          </Text>
          <Button label="Open Team" variant="secondary" onPress={() => router.push('/team')} />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
});
