import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { decideCorrection, fetchPendingCorrections, type PendingCorrection } from '@/lib/api';
import { formatDay, formatTime } from '@/lib/format';
import { PUNCH_LABELS } from '@/lib/punches/types';
import { useAsyncData } from '@/lib/use-async-data';
import { spacing, typography } from '@/theme/tokens';

/**
 * Admin and manager screen: requests to add a missed punch. Approving one
 * adds the punch, marked as a manual correction with the approver's name.
 */
export default function CorrectionApprovalsScreen() {
  const { data: requests, error, isLoading, reload } = useAsyncData(fetchPendingCorrections);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function handleDecision(request: PendingCorrection, status: 'approved' | 'rejected') {
    setDecidingId(request.id);
    setSaveError(null);
    try {
      await decideCorrection(request.id, status);
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : 'Could not save your decision.');
    }
    // Reloaded either way: after a failure the request may already have been decided by someone else.
    await reload();
    setDecidingId(null);
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    await reload();
    setIsRefreshing(false);
  }

  return (
    <Screen isRefreshing={isRefreshing} onRefresh={handleRefresh}>
      <BackButton />
      <ScreenTitle
        title="Correction requests"
        subtitle="Approving adds the punch to that person's day, marked as a manual correction."
      />

      <ErrorBanner message={saveError} />
      <LoadState isLoading={isLoading} error={requests ? null : error} onRetry={reload} />

      {requests && requests.length === 0 && (
        <EmptyState icon="checkmark-circle-outline" title="Nothing to decide" message="There are no pending correction requests." />
      )}

      {requests?.map((request) => (
        <Card key={request.id}>
          <Text style={typography.heading}>{request.full_name}</Text>
          <Text style={typography.body}>
            {PUNCH_LABELS[request.type]} at {formatTime(request.punched_at)}
          </Text>
          <Text style={typography.caption}>
            {formatDay(request.punched_at)} · {request.site_name}
          </Text>
          <Text style={typography.caption}>{request.reason}</Text>

          <View style={styles.actions}>
            <View style={styles.action}>
              <Button
                label="Reject"
                variant="danger"
                onPress={() => handleDecision(request, 'rejected')}
                disabled={decidingId !== null}
              />
            </View>
            <View style={styles.action}>
              <Button
                label="Approve"
                onPress={() => handleDecision(request, 'approved')}
                loading={decidingId === request.id}
                disabled={decidingId !== null}
              />
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Side by side when there is room; one above the other on a narrow phone or with large text.
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  action: {
    flexGrow: 1,
    flexBasis: 120,
  },
});
