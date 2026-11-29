import { StyleSheet, Text, View } from 'react-native';

import { SlideToConfirm } from '@/components/slide-to-confirm';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { allowedPunches, WORK_STATE_LABELS, type WorkState } from '@/lib/punches/punch-state';
import { PUNCH_ACTION_LABELS, type PunchType } from '@/lib/punches/types';
import { colors, spacing, typography } from '@/theme/tokens';

type ClockCardProps = {
  workState: WorkState;
  /** False while there is no GPS position yet, which disables the buttons. */
  canPunch: boolean;
  /** Shown as a warning: the punch is still allowed, but an admin will review it. */
  isOutsideSite: boolean;
  /** The punch being saved right now, if any. */
  savingPunch: PunchType | null;
  onPunch: (type: PunchType) => void;
};

/** Starting and ending the day are slid, so they cannot happen by accident. Breaks are a quick tap. */
const SLID_PUNCHES: PunchType[] = ['in', 'out'];

/**
 * The clock in / clock out control. It asks the state machine which punches
 * are valid right now and shows a control for each, so an invalid punch
 * (such as clocking out before clocking in) cannot even be attempted.
 */
export function ClockCard({ workState, canPunch, isOutsideSite, savingPunch, onPunch }: ClockCardProps) {
  const actions = allowedPunches(workState);
  const isBlocked = !canPunch || savingPunch !== null;

  return (
    <Card>
      <View style={styles.status}>
        <View style={[styles.dot, workState === 'out' ? styles.dotOut : styles.dotIn]} />
        <Text style={typography.heading}>{WORK_STATE_LABELS[workState]}</Text>
      </View>

      {isOutsideSite && (
        <Text style={styles.warning}>
          You are outside your site. You can still continue, but your admin will be asked to review it.
        </Text>
      )}

      <View style={styles.actions}>
        {actions.map((type) =>
          SLID_PUNCHES.includes(type) ? (
            <SlideToConfirm
              key={type}
              label={PUNCH_ACTION_LABELS[type]}
              onConfirm={() => onPunch(type)}
              loading={savingPunch === type}
              disabled={isBlocked}
            />
          ) : (
            <Button
              key={type}
              label={PUNCH_ACTION_LABELS[type]}
              // Starting a break is the optional action, so it is the quieter button.
              variant={type === 'break_start' ? 'secondary' : 'primary'}
              onPress={() => onPunch(type)}
              loading={savingPunch === type}
              disabled={isBlocked}
            />
          ),
        )}
      </View>
    </Card>
  );
}

const DOT_SIZE = 12;

const styles = StyleSheet.create({
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
  },
  dotIn: {
    backgroundColor: colors.success,
  },
  dotOut: {
    backgroundColor: colors.placeholder,
  },
  warning: {
    ...typography.caption,
    color: colors.warning,
  },
  actions: {
    gap: spacing.sm,
  },
});
