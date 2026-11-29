import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ClockCard } from '@/components/clock-card';
import { LocationProblem } from '@/components/location-problem';
import { PunchList } from '@/components/punch-list';
import { RoleBadge } from '@/components/role-badge';
import { SiteStatusCard } from '@/components/site-status-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { fetchMySites } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { useCurrentMembership, useMembership } from '@/lib/membership-context';
import { findNearestSite } from '@/lib/nearest-site';
import { usePunches } from '@/lib/punches/punches-context';
import { currentWorkState } from '@/lib/punches/today';
import type { PunchType } from '@/lib/punches/types';
import { useAsyncData } from '@/lib/use-async-data';
import { useLiveLocation } from '@/lib/use-live-location';
import { spacing, typography } from '@/theme/tokens';

/** Punches that need a selfie. Breaks are quick and do not. */
const PUNCHES_WITH_SELFIE: PunchType[] = ['in', 'out'];

export default function HomeScreen() {
  const { data: session } = authClient.useSession();
  const membership = useCurrentMembership();
  const { reloadMembership } = useMembership();
  const { data: sites, error, isLoading, reload: reloadSites } = useAsyncData(fetchMySites);
  const { location, retry: retryLocation } = useLiveLocation();
  const { today, pendingCount, isSyncing, recordPunch, syncNow, refresh: refreshPunches } = usePunches();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [savingPunch, setSavingPunch] = useState<PunchType | null>(null);
  const [punchError, setPunchError] = useState<string | null>(null);

  const firstName = session?.user.name.split(' ')[0] ?? '';
  const hasSites = sites !== undefined && sites.length > 0;
  const nearest = hasSites && location.status === 'ready' ? findNearestSite(sites, location) : null;
  const workState = currentWorkState(today);

  // Pull down to pick up changes made by an admin and the latest punch statuses.
  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      await Promise.all([reloadMembership(), reloadSites(), refreshPunches()]);
    } catch {
      // Nothing to show: the screen keeps the data it already has.
    }
    setIsRefreshing(false);
  }

  async function handlePunch(type: PunchType) {
    if (!nearest || location.status !== 'ready') {
      return;
    }
    setPunchError(null);

    if (PUNCHES_WITH_SELFIE.includes(type)) {
      router.push({ pathname: '/capture', params: { type, siteId: nearest.site.id } });
      return;
    }

    setSavingPunch(type);
    try {
      await recordPunch({
        clientEventId: Crypto.randomUUID(),
        siteId: nearest.site.id,
        type,
        deviceTime: new Date().toISOString(),
        latitude: location.latitude,
        longitude: location.longitude,
        accuracyM: location.accuracyM,
        isMock: location.isMocked,
        selfieUri: null,
      });
    } catch (failure) {
      setPunchError(failure instanceof Error ? failure.message : 'Could not save. Please try again.');
    }
    setSavingPunch(null);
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

          <ErrorBanner message={punchError} />
          <ClockCard
            workState={workState}
            canPunch={nearest !== null}
            isOutsideSite={nearest !== null && !nearest.isInside}
            savingPunch={savingPunch}
            onPunch={handlePunch}
          />
        </>
      )}

      {pendingCount > 0 && (
        <Card>
          <Text style={typography.heading}>
            {pendingCount} {pendingCount === 1 ? 'punch' : 'punches'} waiting to sync
          </Text>
          <Text style={typography.bodyMuted}>
            Saved on this phone. They are sent automatically when you are back online.
          </Text>
          <Button label="Sync now" variant="secondary" onPress={syncNow} loading={isSyncing} />
        </Card>
      )}

      {today.length > 0 && (
        <Card>
          <Text style={typography.heading}>Today</Text>
          <PunchList punches={today} />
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
  organisation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
