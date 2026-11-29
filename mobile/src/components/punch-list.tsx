import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Badge, type BadgeTone } from '@/components/ui/badge';
import { capitalise, formatTime } from '@/lib/format';
import { PUNCH_LABELS, type PunchType, type PunchView } from '@/lib/punches/types';
import { colors, spacing, typography } from '@/theme/tokens';

type IoniconName = keyof typeof Ionicons.glyphMap;

const PUNCH_ICONS: Record<PunchType, IoniconName> = {
  in: 'log-in-outline',
  out: 'log-out-outline',
  break_start: 'cafe-outline',
  break_end: 'play-outline',
};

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

/** A day's punches as a timeline, each with its status and, if flagged, the reason. */
export function PunchList({ punches }: PunchListProps) {
  return (
    <View style={styles.list}>
      {punches.map((punch) => (
        <PunchRow key={punch.clientEventId} punch={punch} />
      ))}
    </View>
  );
}

function PunchRow({ punch }: { punch: PunchView }) {
  const badge = STATUS_BADGES[punch.status];
  const note = punch.flagReason ?? punch.syncError;

  return (
    <View style={styles.row}>
      <Ionicons name={PUNCH_ICONS[punch.type]} size={22} color={colors.primary} />
      <View style={styles.text}>
        <Text style={typography.body}>{PUNCH_LABELS[punch.type]}</Text>
        <Text style={typography.caption}>{formatTime(punch.time)}</Text>
        {note ? <Text style={styles.note}>{capitalise(note)}</Text> : null}
      </View>
      <Badge label={badge.label} tone={badge.tone} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  text: {
    flex: 1,
    gap: spacing.xs,
  },
  note: {
    ...typography.caption,
    color: colors.warning,
  },
});
