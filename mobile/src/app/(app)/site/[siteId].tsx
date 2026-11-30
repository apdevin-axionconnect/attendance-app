import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, Text } from 'react-native';

import { Avatar } from '@/components/avatar';
import { BackButton } from '@/components/back-button';
import { Card } from '@/components/ui/card';
import { ErrorBanner } from '@/components/ui/error-banner';
import { ListRow } from '@/components/ui/list-row';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { fetchSiteDetail, setSiteAssignment, type SiteMember } from '@/lib/api';
import { formatDistance } from '@/lib/geo';
import { ROLE_LABELS } from '@/lib/roles';
import { useAsyncData } from '@/lib/use-async-data';
import { colors, typography } from '@/theme/tokens';

/** Admin screen: one site and who is allowed to clock in there. */
export default function SiteDetailScreen() {
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  const loadSite = useCallback(() => fetchSiteDetail(siteId), [siteId]);
  const { data: site, error, isLoading, reload } = useAsyncData(loadSite);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);

  async function handleToggle(member: SiteMember, isAssigned: boolean) {
    setSaveError(null);
    setSavingMemberId(member.membership_id);
    try {
      await setSiteAssignment(siteId, member.membership_id, isAssigned);
      await reload();
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : 'Could not save the change.');
    }
    setSavingMemberId(null);
  }

  return (
    <Screen>
      <BackButton />
      <LoadState isLoading={isLoading} error={site ? null : error} onRetry={reload} />

      {site && (
        <>
          <ScreenTitle
            title={site.name}
            subtitle={`${formatDistance(site.radius_m)} radius around ${site.latitude.toFixed(5)}, ${site.longitude.toFixed(5)}`}
          />

          <Text style={typography.heading}>Who can clock in here</Text>
          <ErrorBanner message={saveError} />

          <Card>
            {site.members.map((member) => (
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
                    accessibilityLabel={`${member.full_name} can clock in at ${site.name}`}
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
