import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, MIN_TOUCH_SIZE, spacing, typography } from '@/theme/tokens';

type ListRowProps = {
  title: string;
  subtitle?: string;
  /** Shown at the start of the row, usually an Avatar or an icon. */
  leading?: ReactNode;
  /** Shown at the end of the row, usually a Badge or a Switch. */
  trailing?: ReactNode;
  /** Makes the row tappable and adds a chevron. */
  onPress?: () => void;
};

/** One line in a list: something on the left, a title and subtitle, something on the right. */
export function ListRow({ title, subtitle, leading, trailing, onPress }: ListRowProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      {leading}
      <View style={styles.text}>
        <Text style={typography.body}>{title}</Text>
        {subtitle ? <Text style={typography.caption}>{subtitle}</Text> : null}
      </View>
      {trailing}
      {onPress && <Ionicons name="chevron-forward" size={20} color={colors.placeholder} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH_SIZE,
  },
  rowPressed: {
    opacity: 0.6,
  },
  text: {
    flex: 1,
    gap: spacing.xs,
  },
});
