import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ListRow } from '@/components/ui/list-row';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { type BoardEntry, type BoardState, fetchBoard, fetchFlaggedPunches } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { useAsyncData } from '@/lib/use-async-data';
import { useLiveUpdates } from '@/lib/use-live-updates';
import { colors, spacing, typography } from '@/theme/tokens';

const STATE_BADGES: Record<BoardState, { label: string; tone: BadgeTone }> = {
  in: { label: 'In', tone: 'success' },
  on_break: { label: 'On break', tone: 'warning' },
  out: { label: 'Out', tone: 'neutral' },
  not_arrived: { label: 'Not arrived', tone: 'neutral' },
};

/** The order the summary counts are shown in. */
const SUMMARY_ORDER: BoardState[] = ['in', 'on_break', 'out', 'not_arrived'];

/**
 * Admin and manager tab: who is in right now (Exercise 6).
 *
 * The lists are loaded with a normal request, and a live connection tells
 * the screen when to load them again, so the board updates within a couple
 * of seconds of someone clocking in, with no refresh button.
 */
export default function LiveScreen() {
  const board = useAsyncData(fetchBoard);
  const flagged = useAsyncData(fetchFlaggedPunches);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const reloadBoard = board.reload;
  const reloadFlagged = flagged.reload;
  const isLive = useLiveUpdates(() => {
    reloadBoard();
    reloadFlagged();
  });

  async function handleRefresh() {
    setIsRefreshing(true);
    await Promise.all([reloadBoard(), reloadFlagged()]);
    setIsRefreshing(false);
  }

  const flaggedCount = flagged.data?.length ?? 0;
  const entries = board.data;

  return (
    <Screen hasTabBar isRefreshing={isRefreshing} onRefresh={handleRefresh}>
      <View style={styles.header}>
        <ScreenTitle title="Who is in" />
        <Badge label={isLive ? 'Live' : 'Reconnecting…'} tone={isLive ? 'success' : 'neutral'} />
      </View>

      {flaggedCount > 0 && (
        <Card>
          <Text style={typography.heading}>
            {flaggedCount} flagged {flaggedCount === 1 ? 'punch needs' : 'punches need'} review
          </Text>
          <Button label="Review now" onPress={() => router.push('/flagged')} />
        </Card>
      )}

      <LoadState isLoading={board.isLoading} error={entries ? null : board.error} onRetry={reloadBoard} />

      {entries && (
        <>
          <View style={styles.summary}>
            {SUMMARY_ORDER.map((state) => (
              <SummaryTile key={state} label={STATE_BADGES[state].label} count={countInState(entries, state)} />
            ))}
          </View>

          <Card>
            {entries.map((entry) => (
              <ListRow
                key={entry.membership_id}
                title={entry.full_name}
                subtitle={entry.since ? `Since ${formatTime(entry.since)}` : undefined}
                leading={<Avatar fullName={entry.full_name} />}
                trailing={<Badge label={STATE_BADGES[entry.state].label} tone={STATE_BADGES[entry.state].tone} />}
                onPress={() =>
                  router.push({ pathname: '/member-day/[membershipId]', params: { membershipId: entry.membership_id } })
                }
              />
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}

function countInState(entries: BoardEntry[], state: BoardState): number {
  return entries.filter((entry) => entry.state === state).length;
}

function SummaryTile({ label, count }: { label: string; count: number }) {
  return (
    <View style={styles.tile} accessibilityLabel={`${count} ${label}`}>
      <Text style={styles.tileCount}>{count}</Text>
      <Text style={typography.caption}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
  },
  summary: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    borderRadius: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tileCount: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
});
