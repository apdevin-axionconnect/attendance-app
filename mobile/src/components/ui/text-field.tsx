import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { colors, MIN_TOUCH_SIZE, radius, spacing, typography } from '@/theme/tokens';

type TextFieldProps = TextInputProps & {
  label: string;
  /** Message shown under the field. The border turns red while it is set. */
  error?: string | null;
  /** Hides the typed text and adds a Show / Hide toggle. */
  isPassword?: boolean;
};

/** Labelled text input with focus, error and password states. */
export function TextField({ label, error, isPassword = false, ...inputProps }: TextFieldProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [isTextHidden, setIsTextHidden] = useState(isPassword);

  return (
    <View style={styles.container}>
      <Text style={typography.label}>{label}</Text>

      <View style={[styles.inputRow, isFocused && styles.inputRowFocused, error && styles.inputRowError]}>
        <TextInput
          {...inputProps}
          style={styles.input}
          accessibilityLabel={label}
          placeholderTextColor={colors.placeholder}
          secureTextEntry={isTextHidden}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
        />
        {isPassword && (
          <Pressable
            onPress={() => setIsTextHidden(!isTextHidden)}
            accessibilityRole="button"
            accessibilityLabel={isTextHidden ? 'Show password' : 'Hide password'}
            hitSlop={spacing.sm}
            style={styles.toggle}>
            <Text style={styles.toggleLabel}>{isTextHidden ? 'Show' : 'Hide'}</Text>
          </Pressable>
        )}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH_SIZE + spacing.xs,
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  inputRowFocused: {
    borderColor: colors.primary,
  },
  inputRowError: {
    borderColor: colors.danger,
  },
  input: {
    ...typography.body,
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  toggle: {
    paddingHorizontal: spacing.md,
  },
  toggleLabel: {
    ...typography.label,
    color: colors.primary,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
  },
});
