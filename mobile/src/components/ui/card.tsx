import { type ReactNode, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';

import { colors, radius, raised, spacing } from '@/theme/tokens';

type CardProps = {
  children: ReactNode;
};

/** How far below its resting place a card starts, in points. */
const RISE_DISTANCE = 16;

// Asked once when the app starts. People who have set their phone to
// "reduce motion" get cards that simply appear.
let prefersReducedMotion = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((isEnabled) => {
    prefersReducedMotion = isEnabled;
  })
  .catch(() => {});

/**
 * Raised rounded panel that groups related content. It springs up into
 * place when it first appears. Only its position moves: the content is
 * readable from the first frame, whatever happens to the animation.
 */
export function Card({ children }: CardProps) {
  const [progress] = useState(() => new Animated.Value(prefersReducedMotion ? 1 : 0));

  useEffect(() => {
    const entrance = Animated.spring(progress, { toValue: 1, friction: 7, useNativeDriver: true });
    entrance.start();
    return () => entrance.stop();
  }, [progress]);

  const rise = progress.interpolate({ inputRange: [0, 1], outputRange: [RISE_DISTANCE, 0] });

  return (
    <Animated.View style={[styles.card, { transform: [{ translateY: rise }] }]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    ...raised,
  },
});
