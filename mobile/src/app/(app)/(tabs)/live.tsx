import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { SiteFilter } from '@/components/site-filter';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChipGroup } from '@/components/ui/chip-group';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/ui/list-row';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { type BoardEntry, type BoardState, fetchBoard, fetchFlaggedPunches } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { useAsyncData } from '@/lib/use-async-data';
import { useLiveUpdates } from '@/lib/use-live-updates';
import { spacing, typography } from '@/theme/tokens';

const STATE_BADGES: Record<BoardState, { label: string; tone: BadgeTone }> = {
  in: { label: 'In', tone: 'success' },
  on_break: { label: 'On break', tone: 'warning' },
  out: { label: 'Out', tone: 'neutral' },
  not_arrived: { label: 'Not arrived', tone: 'neutral' },
};

/** The order the filter tabs are shown in. */
const FILTER_ORDER: BoardState[] = ['in', 'on_break', 'out', 'not_arrived'];

/**
 * Admin and manager tab: who is in right now (Exercise 6).
 *
 * The lists are loaded with a normal request, and a live connection tells
 * the screen when to load them again, so the board updates within a couple
 * of seconds of someone clocking in, with no refresh button.
 */
export default function LiveScreen() {
  // null lists everyone; a site id lists only the people assigned to that site.
  const [siteId, setSiteId] = useState<string | null>(null);
  const loadBoard = useCallback(() => fetchBoard(siteId), [siteId]);
  const board = useAsyncData(loadBoard);
  const flagged = useAsyncData(fetchFlaggedPunches);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Which group is listed. Each tab also shows its count, so the totals stay visible.
  const [shownState, setShownState] = useState<BoardState>('in');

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
  const shownEntries = entries?.filter((entry) => entry.state === shownState) ?? [];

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

      <SiteFilter selected={siteId} onSelect={setSiteId} />

      <LoadState isLoading={board.isLoading} error={entries ? null : board.error} onRetry={reloadBoard} />

      {entries && (
        <>
          <ChipGroup
            options={FILTER_ORDER.map((state) => ({
              value: state,
              label: `${STATE_BADGES[state].label} ${countInState(entries, state)}`,
            }))}
            selected={shownState}
            onSelect={setShownState}
          />

          {shownEntries.length === 0 && (
            <EmptyState
              icon="people-outline"
              title={`Nobody is ${STATE_BADGES[shownState].label.toLowerCase()}`}
              message="Pick another group above to see where everyone is."
            />
          )}

          {shownEntries.length > 0 && (
            <Card>
              {shownEntries.map((entry) => (
                <ListRow
                  key={entry.membership_id}
                  title={entry.full_name}
                  subtitle={entry.since ? `Since ${formatTime(entry.since)}` : undefined}
                  leading={<Avatar fullName={entry.full_name} />}
                  onPress={() =>
                    router.push({
                      pathname: '/member-day/[membershipId]',
                      params: { membershipId: entry.membership_id },
                    })
                  }
                />
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}

function countInState(entries: BoardEntry[], state: BoardState): number {
  return entries.filter((entry) => entry.state === state).length;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
});
