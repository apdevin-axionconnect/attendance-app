import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native';

import { useDragToTrigger } from '@/lib/use-drag-to-trigger';
import { colors, fonts, MIN_TOUCH_SIZE, radius, spacing } from '@/theme/tokens';

type SlideToConfirmProps = {
  /** What sliding does, for example "Clock in". */
  label: string;
  onConfirm: () => void;
  /** Shows a spinner and ignores slides while the action is being saved. */
  loading?: boolean;
  disabled?: boolean;
};

/**
 * A button you slide instead of tap, so a phone in a pocket cannot clock
 * someone in by accident.
 *
 * To a screen reader it is an ordinary button with the same label:
 * double-tapping it confirms, because a slide gesture cannot be made there.
 */
export function SlideToConfirm({ label, onConfirm, loading = false, disabled = false }: SlideToConfirmProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const isBlocked = loading || disabled;

  const { offset, panHandlers } = useDragToTrigger({
    maxRight: Math.max(0, trackWidth - KNOB_SIZE - KNOB_MARGIN * 2),
    maxLeft: 0,
    isEnabled: !isBlocked,
    onRight: onConfirm,
  });

  return (
    <View
      style={[styles.track, isBlocked && styles.blocked]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isBlocked, busy: loading }}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'activate' && !isBlocked) {
          onConfirm();
        }
      }}>
      <Text style={styles.hint}>{loading ? 'Saving…' : `Slide to ${label.toLowerCase()}`}</Text>

      <Animated.View {...panHandlers} style={[styles.knob, { transform: [{ translateX: offset }] }]}>
        {loading ? (
          <ActivityIndicator color={colors.onPrimary} />
        ) : (
          <Ionicons name="arrow-forward" size={24} color={colors.onPrimary} />
        )}
      </Animated.View>
    </View>
  );
}

const KNOB_SIZE = MIN_TOUCH_SIZE;
const KNOB_MARGIN = spacing.xs;

const styles = StyleSheet.create({
  track: {
    // A minimum, not a fixed height: with large text the words wrap and the track grows.
    minHeight: KNOB_SIZE + KNOB_MARGIN * 2,
    paddingVertical: KNOB_MARGIN,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  blocked: {
    opacity: 0.6,
  },
  hint: {
    fontSize: 16,
    fontFamily: fonts.semibold,
    color: colors.primary,
    textAlign: 'center',
    // Keeps the words clear of the place where the knob rests.
    paddingLeft: KNOB_SIZE + KNOB_MARGIN * 2,
    paddingRight: spacing.md,
  },
  knob: {
    position: 'absolute',
    left: KNOB_MARGIN,
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
