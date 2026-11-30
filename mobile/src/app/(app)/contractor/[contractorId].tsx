import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, Text } from 'react-native';

import { headcountText } from '@/app/(app)/contractors';
import { Avatar } from '@/components/avatar';
import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { ErrorBanner } from '@/components/ui/error-banner';
import { ListRow } from '@/components/ui/list-row';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { deleteContractor, fetchContractorDetail, setContractorMember, type SiteMember } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/roles';
import { useAsyncData } from '@/lib/use-async-data';
import { colors, typography } from '@/theme/tokens';

/** Admin and manager screen: one contractor and which members come from it. */
export default function ContractorDetailScreen() {
  const { contractorId } = useLocalSearchParams<{ contractorId: string }>();
  const loadContractor = useCallback(() => fetchContractorDetail(contractorId), [contractorId]);
  const { data: contractor, error, isLoading, reload } = useAsyncData(loadContractor);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);
  const [isConfirmingRemoval, setIsConfirmingRemoval] = useState(false);

  async function handleToggle(member: SiteMember, isAssigned: boolean) {
    setSaveError(null);
    setSavingMemberId(member.membership_id);
    try {
      // The server refuses this when the contractor is at its headcount limit.
      await setContractorMember(contractorId, member.membership_id, isAssigned);
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : 'Could not save the change.');
    }
    await reload();
    setSavingMemberId(null);
  }

  async function handleRemove() {
    setSaveError(null);
    try {
      await deleteContractor(contractorId);
      router.back();
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : 'Could not remove the contractor.');
    }
  }

  return (
    <Screen>
      <BackButton />
      <LoadState isLoading={isLoading} error={contractor ? null : error} onRetry={reload} />

      {contractor && (
        <>
          <ScreenTitle
            title={contractor.name}
            subtitle={headcountText({
              headcount: contractor.members.filter((member) => member.is_assigned).length,
              headcount_limit: contractor.headcount_limit,
            })}
          />

          <Text style={typography.heading}>Who comes from this contractor</Text>
          <Text style={typography.caption}>
            A person comes from one contractor at a time. Everyone switched off here is your own employee or belongs
            to another contractor.
          </Text>
          <ErrorBanner message={saveError} />

          <Card>
            {contractor.members.map((member) => (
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
                    accessibilityLabel={`${member.full_name} comes from ${contractor.name}`}
                  />
                }
              />
            ))}
          </Card>

          <Button label="Remove this contractor" variant="danger" onPress={() => setIsConfirmingRemoval(true)} />

          <ConfirmSheet
            isOpen={isConfirmingRemoval}
            title={`Remove ${contractor.name}?`}
            message="Its people stay in your organisation and are counted as your own employees. Past attendance is kept."
            confirmLabel="Remove contractor"
            cancelLabel="Keep"
            onCancel={() => setIsConfirmingRemoval(false)}
            onConfirm={() => {
              setIsConfirmingRemoval(false);
              handleRemove();
            }}
          />
        </>
      )}
    </Screen>
  );
}
