import { useEffect, useState } from 'react';
import { Animated, type DimensionValue, StyleSheet, View } from 'react-native';

import { colors, radius, raised, spacing } from '@/theme/tokens';

import { Button } from './button';
import { ErrorBanner } from './error-banner';

type LoadStateProps = {
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
};

/**
 * The "not ready yet" part of a screen: grey placeholder shapes while
 * loading, or the error with a Try again button. Renders nothing once the
 * data is fine.
 */
export function LoadState({ isLoading, error, onRetry }: LoadStateProps) {
  if (isLoading) {
    return <Skeleton />;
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

const PULSE_HALF_MS = 700;

/**
 * Two placeholder cards shaped like the content that is about to arrive.
 * They pulse gently, so the screen looks busy but nothing jumps when the
 * real content replaces them.
 */
function Skeleton() {
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.4, duration: PULSE_HALF_MS, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: PULSE_HALF_MS, useNativeDriver: true }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);

  return (
    <Animated.View style={[styles.skeleton, { opacity }]} accessible accessibilityLabel="Loading">
      <View style={styles.card}>
        <Bar width="40%" />
        <Bar width="65%" height={28} />
        <Bar width="100%" height={44} />
      </View>
      <View style={styles.card}>
        <Bar width="30%" />
        <Bar width="80%" />
        <Bar width="55%" />
      </View>
    </Animated.View>
  );
}

function Bar({ width, height = 14 }: { width: DimensionValue; height?: number }) {
  return <View style={[styles.bar, { width, height }]} />;
}

const styles = StyleSheet.create({
  skeleton: {
    gap: spacing.lg,
  },
  card: {
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    ...raised,
  },
  bar: {
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  errorBlock: {
    gap: spacing.md,
  },
});
