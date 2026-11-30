import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { ListRow } from '@/components/ui/list-row';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { TextField } from '@/components/ui/text-field';
import { type Contractor, createContractor, fetchContractors } from '@/lib/api';
import { useAsyncData } from '@/lib/use-async-data';
import { validateWholeNumber } from '@/lib/validation';
import { colors, typography } from '@/theme/tokens';

const MAX_HEADCOUNT = 100_000;

/** "3 of 10 people", or "3 people" when the contractor has no limit. */
export function headcountText(contractor: Pick<Contractor, 'headcount' | 'headcount_limit'>): string {
  const people = contractor.headcount === 1 ? 'person' : 'people';
  return contractor.headcount_limit === null
    ? `${contractor.headcount} ${people}`
    : `${contractor.headcount} of ${contractor.headcount_limit} ${people}`;
}

/**
 * Admin and manager screen: the outside agencies that supply people, how
 * many people each has here, and the most each is allowed.
 */
export default function ContractorsScreen() {
  const { data: contractors, error, isLoading, reload } = useAsyncData(fetchContractors);
  const [name, setName] = useState('');
  const [limit, setLimit] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  // Coming back from a contractor's own screen shows its new headcount.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  async function handleAdd() {
    const newNameError = name.trim().length === 0 ? "Enter the contractor's name." : null;
    // The limit is optional: left empty, the contractor has none.
    const newLimitError = limit.trim().length === 0 ? null : validateWholeNumber(limit, 1, MAX_HEADCOUNT);
    setNameError(newNameError);
    setLimitError(newLimitError);
    setFormError(null);
    if (newNameError || newLimitError) {
      return;
    }

    setIsAdding(true);
    try {
      await createContractor(name.trim(), limit.trim().length === 0 ? null : Number(limit));
      setName('');
      setLimit('');
      await reload();
    } catch (failure) {
      setFormError(failure instanceof Error ? failure.message : 'Could not add the contractor.');
    }
    setIsAdding(false);
  }

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="Contractors" subtitle="Agencies that supply people, and how many each may have here." />

      <LoadState isLoading={isLoading} error={contractors ? null : error} onRetry={reload} />

      {contractors && contractors.length === 0 && (
        <EmptyState
          icon="briefcase-outline"
          title="No contractors yet"
          message="Everyone is counted as your own employee until you add a contractor and say who comes from it."
        />
      )}

      {contractors && contractors.length > 0 && (
        <Card>
          {contractors.map((contractor) => (
            <ListRow
              key={contractor.id}
              title={contractor.name}
              subtitle={headcountText(contractor)}
              leading={<Ionicons name="briefcase-outline" size={24} color={colors.primary} />}
              onPress={() =>
                router.push({ pathname: '/contractor/[contractorId]', params: { contractorId: contractor.id } })
              }
            />
          ))}
        </Card>
      )}

      <Card>
        <Text style={typography.heading}>Add a contractor</Text>
        <ErrorBanner message={formError} />
        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          error={nameError}
          placeholder="BuildRight Staffing"
          maxLength={80}
        />
        <TextField
          label="Most people allowed (optional)"
          value={limit}
          onChangeText={setLimit}
          error={limitError}
          placeholder="No limit"
          keyboardType="number-pad"
          maxLength={6}
        />
        <Button label="Add contractor" onPress={handleAdd} loading={isAdding} />
      </Card>
    </Screen>
  );
}
