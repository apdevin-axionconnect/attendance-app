import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/ui/list-row';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { fetchShifts } from '@/lib/api';
import { useAsyncData } from '@/lib/use-async-data';
import { colors } from '@/theme/tokens';

/** Admin and manager screen: the organisation's shifts. */
export default function ShiftsScreen() {
  const { data: shifts, error, isLoading, reload } = useAsyncData(fetchShifts);

  // Coming back from "Add shift" or a shift's detail screen shows fresh data.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="Shifts" subtitle="Working hours, used to work out late days and overtime." />

      <Button label="Add shift" onPress={() => router.push('/add-shift')} />

      <LoadState isLoading={isLoading} error={shifts ? null : error} onRetry={reload} />

      {shifts && shifts.length === 0 && (
        <EmptyState
          icon="time-outline"
          title="No shifts yet"
          message="Add a shift, then choose who works it. Without a shift, a person is simply present or absent."
        />
      )}

      {shifts && shifts.length > 0 && (
        <Card>
          {shifts.map((shift) => (
            <ListRow
              key={shift.id}
              title={shift.name}
              subtitle={`${shift.start_time} to ${shift.end_time} · ${shift.grace_minutes} min grace · ${shift.assigned_count} assigned`}
              leading={<Ionicons name="time" size={24} color={colors.primary} />}
              onPress={() => router.push({ pathname: '/shift/[shiftId]', params: { shiftId: shift.id } })}
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}
