import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { formatLeaveDates } from '@/components/leave-status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { decideLeave, fetchPendingLeave, type PendingLeaveRequest } from '@/lib/api';
import { useAsyncData } from '@/lib/use-async-data';
import { spacing, typography } from '@/theme/tokens';

/** Admin and manager screen: leave requests waiting for a decision. */
export default function LeaveApprovalsScreen() {
  const { data: requests, error, isLoading, reload } = useAsyncData(fetchPendingLeave);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function handleDecision(request: PendingLeaveRequest, status: 'approved' | 'rejected') {
    setDecidingId(request.id);
    setSaveError(null);
    try {
      // The server also notifies the person who asked.
      await decideLeave(request.id, status);
      await reload();
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : 'Could not save your decision.');
    }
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
      <ScreenTitle title="Leave requests" subtitle="The person is notified as soon as you decide." />

      <ErrorBanner message={saveError} />
      <LoadState isLoading={isLoading} error={requests ? null : error} onRetry={reload} />

      {requests && requests.length === 0 && (
        <EmptyState icon="checkmark-circle-outline" title="Nothing to decide" message="There are no pending leave requests." />
      )}

      {requests?.map((request) => (
        <Card key={request.id}>
          <Text style={typography.heading}>{request.full_name}</Text>
          <Text style={typography.body}>{formatLeaveDates(request.start_date, request.end_date)}</Text>
          {request.reason ? <Text style={typography.caption}>{request.reason}</Text> : null}

          <View style={styles.actions}>
            <View style={styles.action}>
              <Button
                label="Reject"
                variant="secondary"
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
