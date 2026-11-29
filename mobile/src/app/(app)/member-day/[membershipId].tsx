import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { BackButton } from '@/components/back-button';
import { PunchList } from '@/components/punch-list';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { fetchMemberDay } from '@/lib/api';
import { mergeTodayPunches } from '@/lib/punches/today';
import { useAsyncData } from '@/lib/use-async-data';
import { useLiveUpdates } from '@/lib/use-live-updates';

/** Admin screen: one member's punches today, as a timeline. */
export default function MemberDayScreen() {
  const { membershipId } = useLocalSearchParams<{ membershipId: string }>();
  const loadDay = useCallback(() => fetchMemberDay(membershipId), [membershipId]);
  const { data: day, error, isLoading, reload } = useAsyncData(loadDay);

  useLiveUpdates(reload);

  return (
    <Screen>
      <BackButton />
      <LoadState isLoading={isLoading} error={day ? null : error} onRetry={reload} />

      {day && (
        <>
          <ScreenTitle title={day.full_name} subtitle="Today's timeline" />
          {day.punches.length === 0 ? (
            <EmptyState icon="time-outline" title="No punches today" message="This person has not clocked in yet." />
          ) : (
            <Card>
              {/* An admin's view has no phone queue, so there are no pending punches to merge in. */}
              <PunchList punches={mergeTodayPunches(day.punches, [])} />
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
