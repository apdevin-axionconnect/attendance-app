import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/theme/tokens';

import { Button } from './button';
import { ErrorBanner } from './error-banner';

type LoadStateProps = {
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
};

/**
 * The "not ready yet" part of a screen: a spinner while loading, or the
 * error with a Try again button. Renders nothing once the data is fine.
 */
export function LoadState({ isLoading, error, onRetry }: LoadStateProps) {
  if (isLoading) {
    return <ActivityIndicator color={colors.primary} style={styles.spinner} accessibilityLabel="Loading" />;
  }
  if (error) {
    return (
      <View style={styles.errorBlock}>
        <ErrorBanner message={error} />
        <Button label="Try again" variant="secondary" onPress={onRetry} />
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  spinner: {
    paddingVertical: spacing.xl,
  },
  errorBlock: {
    gap: spacing.md,
  },
});
