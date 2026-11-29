import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius, spacing } from '@/theme/tokens';

export type BadgeTone = 'primary' | 'neutral' | 'danger' | 'success' | 'warning';

type BadgeProps = {
  label: string;
  tone?: BadgeTone;
};

const TONE_COLORS: Record<BadgeTone, { background: string; text: string }> = {
  primary: { background: colors.primarySoft, text: colors.primary },
  neutral: { background: colors.surfaceMuted, text: colors.textMuted },
  danger: { background: colors.dangerSoft, text: colors.danger },
  success: { background: colors.successSoft, text: colors.success },
  warning: { background: colors.warningSoft, text: colors.warning },
};

/** Small coloured label, used for roles and statuses. */
export function Badge({ label, tone = 'neutral' }: BadgeProps) {
  const toneColors = TONE_COLORS[tone];

  return (
    <View style={[styles.badge, { backgroundColor: toneColors.background }]}>
      <Text style={[styles.label, { color: toneColors.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm + spacing.xs,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  label: {
    fontSize: 13,
    fontFamily: fonts.semibold,
  },
});
