import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colors, fonts, MIN_TOUCH_SIZE, radius, spacing } from '@/theme/tokens';

type ButtonProps = {
  label: string;
  onPress: () => void;
  /**
   * "primary" is the main action on a screen, "secondary" is everything
   * else, and "danger" removes or rejects something.
   */
  variant?: 'primary' | 'secondary' | 'danger';
  /** Shows a spinner and blocks taps, so a double tap cannot submit twice. */
  loading?: boolean;
  disabled?: boolean;
};

export function Button({ label, onPress, variant = 'primary', loading = false, disabled = false }: ButtonProps) {
  const isBlocked = loading || disabled;
  const look = VARIANT_LOOKS[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={isBlocked}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isBlocked, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        look.resting,
        pressed && look.pressed,
        pressed && styles.pressedIn,
        isBlocked && styles.blocked,
      ]}>
      {loading ? (
        <ActivityIndicator color={look.content} />
      ) : (
        <Text style={[styles.label, { color: look.content }]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TOUCH_SIZE + spacing.xs,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.primary,
  },
  primaryPressed: {
    backgroundColor: colors.primaryPressed,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryPressed: {
    backgroundColor: colors.primarySoft,
  },
  danger: {
    backgroundColor: colors.dangerSoft,
  },
  dangerPressed: {
    opacity: 0.8,
  },
  // The button dips slightly under the finger.
  pressedIn: {
    transform: [{ scale: 0.97 }],
  },
  blocked: {
    opacity: 0.6,
  },
  label: {
    fontSize: 16,
    fontFamily: fonts.semibold,
  },
});

const VARIANT_LOOKS = {
  primary: { resting: styles.primary, pressed: styles.primaryPressed, content: colors.onPrimary },
  secondary: { resting: styles.secondary, pressed: styles.secondaryPressed, content: colors.primary },
  danger: { resting: styles.danger, pressed: styles.dangerPressed, content: colors.danger },
};
