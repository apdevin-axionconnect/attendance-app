import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, fonts, MIN_TOUCH_SIZE, spacing, typography } from '@/theme/tokens';

/** "Back" link for the top of screens that are opened from another screen. */
export function BackButton() {
  return (
    <Pressable
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel="Go back"
      hitSlop={spacing.sm}
      style={styles.button}>
      <Ionicons name="chevron-back" size={22} color={colors.primary} />
      <Text style={styles.label}>Back</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: MIN_TOUCH_SIZE,
    gap: spacing.xs,
  },
  label: {
    ...typography.body,
    fontFamily: fonts.semibold,
    color: colors.primary,
  },
});
