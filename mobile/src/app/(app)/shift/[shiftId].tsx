import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, Text } from 'react-native';

import { Avatar } from '@/components/avatar';
import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorBanner } from '@/components/ui/error-banner';
import { ListRow } from '@/components/ui/list-row';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { assignMembersToShift, fetchShiftDetail, setShiftAssignment, type SiteMember } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/roles';
import { useAsyncData } from '@/lib/use-async-data';
import { colors, typography } from '@/theme/tokens';

/** Stands in for a member id while everyone is being moved at once. */
const EVERYONE = 'everyone';

/** Admin screen: one shift and who works it. */
export default function ShiftDetailScreen() {
  const { shiftId } = useLocalSearchParams<{ shiftId: string }>();
  const loadShift = useCallback(() => fetchShiftDetail(shiftId), [shiftId]);
  const { data: shift, error, isLoading, reload } = useAsyncData(loadShift);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);

  /** Puts everyone who is not yet on this shift onto it, in one request. */
  async function handleAssignEveryone(members: SiteMember[]) {
    setSaveError(null);
    setSavingMemberId(EVERYONE);
    try {
      await assignMembersToShift(
        shiftId,
        members.filter((member) => !member.is_assigned).map((member) => member.membership_id),
      );
      await reload();
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : 'Could not save the change.');
    }
    setSavingMemberId(null);
  }

  async function handleToggle(member: SiteMember, isAssigned: boolean) {
    setSaveError(null);
    setSavingMemberId(member.membership_id);
    try {
      await setShiftAssignment(shiftId, member.membership_id, isAssigned);
      await reload();
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : 'Could not save the change.');
    }
    setSavingMemberId(null);
  }

  return (
    <Screen>
      <BackButton />
      <LoadState isLoading={isLoading} error={shift ? null : error} onRetry={reload} />

      {shift && (
        <>
          <ScreenTitle
            title={shift.name}
            subtitle={`${shift.start_time} to ${shift.end_time} · ${shift.grace_minutes} min grace`}
          />

          <Text style={typography.heading}>Who works this shift</Text>
          <Text style={typography.caption}>
            A person is on one shift at a time. Switching someone on here moves them from their old shift
            starting today.
          </Text>
          <ErrorBanner message={saveError} />

          {shift.members.some((member) => !member.is_assigned) && (
            <Button
              label="Put everyone on this shift"
              variant="secondary"
              onPress={() => handleAssignEveryone(shift.members)}
              loading={savingMemberId === EVERYONE}
              disabled={savingMemberId !== null}
            />
          )}

          <Card>
            {shift.members.map((member) => (
              <ListRow
                key={member.membership_id}
                title={member.full_name}
                subtitle={ROLE_LABELS[member.role]}
                leading={<Avatar fullName={member.full_name} />}
                trailing={
                  <Switch
                    value={member.is_assigned}
                    onValueChange={(isAssigned) => handleToggle(member, isAssigned)}
                    disabled={savingMemberId !== null}
                    trackColor={{ true: colors.primary, false: colors.outline }}
                    // Set by hand: the phone's default thumb is white, which vanishes on the dark look's light track.
                    thumbColor={member.is_assigned ? colors.onPrimary : colors.surface}
                    accessibilityLabel={`${member.full_name} works the ${shift.name} shift`}
                  />
                }
              />
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
