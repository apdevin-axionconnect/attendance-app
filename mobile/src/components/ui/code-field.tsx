import { useState } from 'react';
import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { colors, fonts, MIN_TOUCH_SIZE, spacing, typography } from '@/theme/tokens';

type CodeFieldProps = Pick<TextInputProps, 'autoFocus' | 'onSubmitEditing'> & {
  label: string;
  value: string;
  onChangeText: (code: string) => void;
  /** How many characters the code has. One box is drawn for each. */
  length: number;
  /** Message shown under the boxes. Their borders turn red while it is set. */
  error?: string | null;
};

/**
 * A short code shown as one box per character. Underneath it is a single
 * ordinary text input stretched over the boxes, so typing, deleting and
 * pasting all behave the way the phone's keyboard normally does.
 *
 * The boxes show the code tidied up (capitals, no spaces around it). The
 * typed text itself is passed on unchanged, because rewriting text while
 * someone types makes some Android keyboards repeat letters.
 */
export function CodeField({ label, value, onChangeText, length, error, ...inputProps }: CodeFieldProps) {
  const [isFocused, setIsFocused] = useState(false);
  const boxNumbers = Array.from({ length }, (_unused, index) => index);
  const shown = value.trim().toUpperCase();

  return (
    <View style={styles.container}>
      <Text style={typography.label}>{label}</Text>

      <View>
        <View style={styles.boxes} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {boxNumbers.map((index) => (
            <View
              key={index}
              style={[
                styles.box,
                // The box the next character will go into.
                isFocused && index === Math.min(shown.length, length - 1) && styles.boxCurrent,
                error && styles.boxError,
              ]}>
              <Text style={styles.character} maxFontSizeMultiplier={1.2}>
                {shown[index] ?? ''}
              </Text>
            </View>
          ))}
        </View>

        <TextInput
          {...inputProps}
          value={value}
          // Normal typing passes through untouched; only an over-long or padded paste is cut to fit.
          onChangeText={(text) => onChangeText(text.length > length ? text.trim().slice(0, length) : text)}
          accessibilityLabel={label}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          returnKeyType="done"
          caretHidden
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          style={styles.input}
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  boxes: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  box: {
    flex: 1,
    height: MIN_TOUCH_SIZE + spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.outline,
    backgroundColor: colors.surface,
  },
  boxCurrent: {
    borderColor: colors.primary,
  },
  boxError: {
    borderColor: colors.danger,
  },
  character: {
    fontSize: 22,
    fontFamily: fonts.bold,
    color: colors.text,
  },
  // Covers the boxes and takes the taps, but its own text is not drawn:
  // the boxes show the characters instead.
  input: {
    ...StyleSheet.absoluteFill,
    color: 'transparent',
  },
  error: {
    ...typography.caption,
    color: colors.danger,
  },
});
