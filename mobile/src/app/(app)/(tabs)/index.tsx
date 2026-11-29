import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { LocationProblem } from '@/components/location-problem';
import { RoleBadge } from '@/components/role-badge';
import { SiteStatusCard } from '@/components/site-status-card';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { fetchMySites } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { useCurrentMembership, useMembership } from '@/lib/membership-context';
import { findNearestSite } from '@/lib/nearest-site';
import { useAsyncData } from '@/lib/use-async-data';
import { useLiveLocation } from '@/lib/use-live-location';
import { spacing, typography } from '@/theme/tokens';

export default function HomeScreen() {
  const { data: session } = authClient.useSession();
  const membership = useCurrentMembership();
  const { reloadMembership } = useMembership();
  const { data: sites, error, isLoading, reload: reloadSites } = useAsyncData(fetchMySites);
  const { location, retry: retryLocation } = useLiveLocation();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const firstName = session?.user.name.split(' ')[0] ?? '';
  const hasSites = sites !== undefined && sites.length > 0;
  const nearest = hasSites && location.status === 'ready' ? findNearestSite(sites, location) : null;

  // Pull down to pick up a role or site change made by an admin.
  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      await Promise.all([reloadMembership(), reloadSites()]);
    } catch {
      // Nothing to show: the screen keeps the data it already has.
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
        <View style={styles.organisation}>
          <Text style={typography.bodyMuted}>{membership.org_name}</Text>
          <RoleBadge role={membership.role} />
        </View>
      </View>

      <LoadState isLoading={isLoading} error={sites ? null : error} onRetry={reloadSites} />

      {sites && !hasSites && (
        <EmptyState
          icon="location-outline"
          title="No site assigned yet"
          message="Ask your admin to assign you to a work site. Pull down to refresh once they have."
        />
      )}

      {hasSites && (
        <>
          <LocationProblem location={location} onRetry={retryLocation} />
          {(location.status === 'loading' || location.status === 'ready') && (
            <SiteStatusCard nearest={nearest} accuracyM={location.status === 'ready' ? location.accuracyM : null} />
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
  organisation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
