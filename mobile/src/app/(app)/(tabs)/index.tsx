import * as Crypto from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ClockCard } from '@/components/clock-card';
import { LocationProblem } from '@/components/location-problem';
import { PunchList } from '@/components/punch-list';
import { RoleBadge } from '@/components/role-badge';
import { SiteStatusCard } from '@/components/site-status-card';
import { WeekHoursCard } from '@/components/week-hours-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { fetchMyShift, fetchMySites, fetchMyWeek } from '@/lib/api';
import { tapError, tapSuccess } from '@/lib/haptics';
import { authClient } from '@/lib/auth-client';
import { toIsoDate } from '@/lib/format';
import { useCurrentMembership, useMembership } from '@/lib/membership-context';
import { findNearestSite } from '@/lib/nearest-site';
import { usePunches } from '@/lib/punches/punches-context';
import { currentWorkState, workedMinutesSoFar } from '@/lib/punches/today';
import type { PunchType } from '@/lib/punches/types';
import { canManageOrganisation } from '@/lib/roles';
import { useAsyncData } from '@/lib/use-async-data';
import { useLiveLocation } from '@/lib/use-live-location';
import { useNow } from '@/lib/use-now';
import { spacing, typography } from '@/theme/tokens';

/** How often the hours on screen are brought up to date. */
const HOURS_REFRESH_MS = 60_000;

/** Punches that need a selfie. Breaks are quick and do not. */
const PUNCHES_WITH_SELFIE: PunchType[] = ['in', 'out'];

export default function HomeScreen() {
  const { data: session } = authClient.useSession();
  const membership = useCurrentMembership();
  const { reloadMembership } = useMembership();
  // The site list is saved on the phone, so Home still works with no connection.
  const sitesCacheKey = `my-sites:${session?.user.id ?? ''}`;
  const {
    data: sites,
    error,
    isLoading,
    reload: reloadSites,
  } = useAsyncData(fetchMySites, { cacheKey: sitesCacheKey });
  // This week's hours. If they cannot be loaded the card is simply left out.
  const { data: week, reload: reloadWeek } = useAsyncData(fetchMyWeek, {
    cacheKey: `my-week:${session?.user.id ?? ''}`,
  });
  // The person's shift, shown under their name. Left out if they are on none or it cannot be loaded.
  const { data: shift } = useAsyncData(fetchMyShift, { cacheKey: `my-shift:${session?.user.id ?? ''}` });
  const now = useNow(HOURS_REFRESH_MS);
  const todayDate = toIsoDate(now);

  const { location, retry: retryLocation } = useLiveLocation();
  const { today, isLoaded, pendingCount, isSyncing, recordPunch, syncNow, refresh: refreshPunches } = usePunches();
  // At midnight the date changes: fetch the week and today's punches again,
  // so a new day (and on Monday a new week) starts clean. Nothing is fetched
  // when Home first opens, because both were loaded a moment ago.
  const loadedForDate = useRef(todayDate);
  useEffect(() => {
    if (loadedForDate.current !== todayDate) {
      loadedForDate.current = todayDate;
      reloadWeek();
      refreshPunches();
    }
  }, [todayDate, reloadWeek, refreshPunches]);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyPunch, setBusyPunch] = useState<PunchType | null>(null);
  const [punchError, setPunchError] = useState<string | null>(null);

  // Coming back to Home (for example from the Sites screen, or from the
  // selfie screen) picks up a new site assignment and re-enables the buttons.
  useFocusEffect(
    useCallback(() => {
      setBusyPunch(null);
      reloadSites();
    }, [reloadSites]),
  );

  const firstName = session?.user.name.split(' ')[0] ?? '';
  const hasSites = sites !== undefined && sites.length > 0;
  const nearest = hasSites && location.status === 'ready' ? findNearestSite(sites, location) : null;
  const workState = currentWorkState(today);
  const isManager = canManageOrganisation(membership.role);

  // Pull down to pick up changes made by an admin and the latest punch statuses.
  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      await Promise.all([reloadMembership(), reloadSites(), reloadWeek(), refreshPunches()]);
    } catch {
      // Nothing to show: the screen keeps the data it already has.
    }
    setIsRefreshing(false);
  }

  async function handlePunch(type: PunchType) {
    // busyPunch also stops a quick double tap from opening two selfie screens.
    if (busyPunch !== null || !nearest || location.status !== 'ready') {
      return;
    }
    setPunchError(null);
    setBusyPunch(type);

    if (PUNCHES_WITH_SELFIE.includes(type)) {
      // busyPunch is cleared when this screen comes back into focus.
      router.push({ pathname: '/capture', params: { type, siteId: nearest.site.id } });
      return;
    }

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
        selfieFileName: null,
      });
      tapSuccess();
    } catch (failure) {
      tapError();
      setPunchError(failure instanceof Error ? failure.message : 'Could not save. Please try again.');
    }
    setBusyPunch(null);
  }

  return (
    <Screen hasTabBar isRefreshing={isRefreshing} onRefresh={handleRefresh}>
      <View style={styles.header}>
        <Text style={typography.bodyMuted}>{greetingFor(now)}</Text>
        <Text style={typography.title} accessibilityRole="header">
          {firstName}
        </Text>
        <View style={styles.organisation}>
          <Text style={typography.bodyMuted}>{membership.org_name}</Text>
          <RoleBadge role={membership.role} />
        </View>
        {shift && (
          <Text style={typography.caption}>
            {shift.name} shift · {shift.start_time} to {shift.end_time}
          </Text>
        )}
      </View>

      <LoadState isLoading={isLoading} error={sites ? null : error} onRetry={reloadSites} />

      {sites && !hasSites && isManager && (
        <Card>
          <Text style={typography.heading}>Set up your first site</Text>
          <Text style={typography.bodyMuted}>
            A site is a place where your team clocks in. Stand at your workplace and add it; you are
            assigned to it automatically. Then invite your team from Manage.
          </Text>
          <Button label="Add a site" onPress={() => router.push('/add-site')} />
        </Card>
      )}

      {sites && !hasSites && !isManager && (
        <EmptyState
          icon="location-outline"
          title="No site assigned yet"
          message="Ask your admin to assign you to a work site. This screen updates when you come back to it."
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
            // Until today's punches have been read, nobody knows whether the
            // person is clocked in, so no button is offered yet.
            canPunch={isLoaded && nearest !== null}
            isOutsideSite={nearest !== null && !nearest.isInside}
            savingPunch={busyPunch}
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

      {week && <WeekHoursCard days={week} todayDate={todayDate} todayMinutes={workedMinutesSoFar(today, now, todayDate)} />}

      <Button label="See my month" variant="secondary" onPress={() => router.push('/my-attendance')} />
      <Button label="Missed a punch?" variant="secondary" onPress={() => router.push('/corrections')} />
    </Screen>
  );
}

/** "Good morning", "Good afternoon" or "Good evening", by the phone's clock. */
function greetingFor(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning,';
  if (hour < 18) return 'Good afternoon,';
  return 'Good evening,';
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
  organisation: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
