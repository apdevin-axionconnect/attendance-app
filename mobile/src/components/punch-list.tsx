import { StyleSheet, Text, View } from 'react-native';

import { Badge, type BadgeTone } from '@/components/ui/badge';
import { capitalise, formatTime } from '@/lib/format';
import { PUNCH_LABELS, type PunchView } from '@/lib/punches/types';
import { colors, spacing, typography } from '@/theme/tokens';

const STATUS_BADGES: Record<PunchView['status'], { label: string; tone: BadgeTone }> = {
  accepted: { label: 'Accepted', tone: 'success' },
  flagged: { label: 'Flagged', tone: 'warning' },
  rejected: { label: 'Rejected', tone: 'danger' },
  pending: { label: 'Waiting to sync', tone: 'neutral' },
  refused: { label: 'Not accepted', tone: 'danger' },
};

type PunchListProps = {
  punches: PunchView[];
};

/**
 * A day's punches as a timeline: a dot for each punch, joined by a line,
 * so the day reads from top to bottom. Each has its status and, if it was
 * flagged, the reason.
 */
export function PunchList({ punches }: PunchListProps) {
  return (
    <View>
      {punches.map((punch, index) => (
        <PunchRow key={punch.clientEventId} punch={punch} isLast={index === punches.length - 1} />
      ))}
    </View>
  );
}

function PunchRow({ punch, isLast }: { punch: PunchView; isLast: boolean }) {
  const badge = STATUS_BADGES[punch.status];
  const note = punch.flagReason ?? punch.syncError;

  return (
    <View style={styles.row}>
      <View style={styles.rail} accessible={false}>
        <View style={styles.dot} />
        {!isLast && <View style={styles.line} />}
      </View>

      <View style={[styles.text, !isLast && styles.textWithNext]}>
        <View style={styles.heading}>
          <Text style={typography.label}>{formatTime(punch.time)}</Text>
          <Badge label={badge.label} tone={badge.tone} />
        </View>
        <Text style={typography.body}>{PUNCH_LABELS[punch.type]}</Text>
        {note ? <Text style={styles.note}>{capitalise(note)}</Text> : null}
      </View>
    </View>
  );
}

const DOT_SIZE = 12;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  rail: {
    alignSelf: 'stretch',
    alignItems: 'center',
    width: DOT_SIZE,
    paddingTop: spacing.xs,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: colors.primary,
  },
  line: {
    flex: 1,
    width: 2,
    backgroundColor: colors.border,
  },
  text: {
    flex: 1,
    gap: spacing.xs,
  },
  heading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  textWithNext: {
    paddingBottom: spacing.md,
  },
  note: {
    ...typography.caption,
    color: colors.warning,
  },
});
