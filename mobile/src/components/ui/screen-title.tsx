import { StyleSheet, Text, View } from 'react-native';

import { spacing, typography } from '@/theme/tokens';

type ScreenTitleProps = {
  title: string;
  subtitle?: string;
};

/** Large heading at the top of a screen, with an optional line of explanation. */
export function ScreenTitle({ title, subtitle }: ScreenTitleProps) {
  return (
    <View style={styles.container}>
      <Text style={typography.title} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text style={typography.bodyMuted}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
});
