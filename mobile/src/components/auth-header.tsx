import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '@/theme/tokens';

type AuthHeaderProps = {
  title: string;
  subtitle: string;
};

/** App mark, title and one-line explanation shown at the top of the sign-in and sign-up screens. */
export function AuthHeader({ title, subtitle }: AuthHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={styles.mark} accessible={false}>
        <Text style={styles.markLetter}>A</Text>
      </View>
      <Text style={typography.title} accessibilityRole="header">
        {title}
      </Text>
      <Text style={typography.bodyMuted}>{subtitle}</Text>
    </View>
  );
}

const MARK_SIZE = 56;

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  mark: {
    width: MARK_SIZE,
    height: MARK_SIZE,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  markLetter: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.onPrimary,
  },
});
