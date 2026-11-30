import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { SelfieImage } from '@/components/selfie-image';
import { SwipeToDecide } from '@/components/swipe-to-decide';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { fetchFlaggedPunches, type FlaggedPunch, reviewPunch } from '@/lib/api';
import { capitalise, formatDay, formatTime } from '@/lib/format';
import { formatDistance } from '@/lib/geo';
import { PUNCH_LABELS } from '@/lib/punches/types';
import { useAsyncData } from '@/lib/use-async-data';
import { useLiveUpdates } from '@/lib/use-live-updates';
import { spacing, typography } from '@/theme/tokens';

/** Admin screen: punches the server flagged, each with the evidence and a decision. */
export default function FlaggedScreen() {
  const { data: punches, error, isLoading, reload } = useAsyncData(fetchFlaggedPunches);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // A rejection cannot be undone, so it is confirmed first. Approving is not.
  const [punchToReject, setPunchToReject] = useState<FlaggedPunch | null>(null);

  // Another admin may be reviewing at the same time; keep the queue current.
  useLiveUpdates(reload);

  async function handleDecision(punch: FlaggedPunch, status: 'accepted' | 'rejected') {
    setDecidingId(punch.id);
    setSaveError(null);
    try {
      await reviewPunch(punch.id, status);
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : 'Could not save your decision.');
    }
    // Reloaded either way: after a failure the punch may already have been decided by another admin.
    await reload();
    setDecidingId(null);
  }

  return (
    <Screen>
      <BackButton />
      <ScreenTitle
        title="Flagged punches"
        subtitle="Check the selfie and the reason. Swipe right to approve or left to reject, or use the buttons."
      />

      <ErrorBanner message={saveError} />
      <LoadState isLoading={isLoading} error={punches ? null : error} onRetry={reload} />

      {punches && punches.length === 0 && (
        <EmptyState
          icon="checkmark-circle-outline"
          title="All clear"
          message="There are no flagged punches to review."
        />
      )}

      {punches?.map((punch) => (
        <SwipeToDecide
          key={punch.id}
          isEnabled={decidingId === null}
          onApprove={() => handleDecision(punch, 'accepted')}
          onReject={() => setPunchToReject(punch)}>
          <Card>
            <View style={styles.evidence}>
              {punch.has_selfie && <SelfieImage punchId={punch.id} />}
              <View style={styles.details}>
                <Text style={typography.heading}>{punch.full_name}</Text>
                <Text style={typography.body}>{PUNCH_LABELS[punch.type]}</Text>
                <Text style={typography.caption}>
                  {formatDay(punch.punched_at)}, {formatTime(punch.punched_at)} · {punch.site_name}
                </Text>
                {punch.distance_m !== null && (
                  <Text style={typography.caption}>
                    {formatDistance(punch.distance_m)} from the centre (allowed {formatDistance(punch.radius_m)})
                  </Text>
                )}
                <Badge label={capitalise(punch.flag_reason ?? 'flagged')} tone="warning" />
                {punch.is_offline && (
                  <Text style={typography.caption}>
                    Made offline. The time above is the phone&apos;s; it reached the server at{' '}
                    {formatTime(punch.server_time)} on {formatDay(punch.server_time)}.
                  </Text>
                )}
                {punch.face_score !== null && (
                  <Text style={typography.caption}>
                    Face match {Math.round(punch.face_score * 100)}% (compared with their enrolled face)
                  </Text>
                )}
              </View>
            </View>

            <View style={styles.actions}>
              <View style={styles.action}>
                <Button
                  label="Reject"
                  variant="danger"
                  onPress={() => setPunchToReject(punch)}
                  disabled={decidingId !== null}
                />
              </View>
              <View style={styles.action}>
                <Button
                  label="Approve"
                  onPress={() => handleDecision(punch, 'accepted')}
                  loading={decidingId === punch.id}
                  disabled={decidingId !== null}
                />
              </View>
            </View>
          </Card>
        </SwipeToDecide>
      ))}

      <ConfirmSheet
        isOpen={punchToReject !== null}
        title={`Reject this punch from ${punchToReject?.full_name ?? 'this person'}?`}
        message="The punch will not count towards their attendance. This cannot be undone."
        confirmLabel="Reject punch"
        cancelLabel="Keep for now"
        onCancel={() => setPunchToReject(null)}
        onConfirm={() => {
          if (punchToReject) handleDecision(punchToReject, 'rejected');
          setPunchToReject(null);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  evidence: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  details: {
    flexGrow: 1,
    flexBasis: 160,
    gap: spacing.xs,
  },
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
