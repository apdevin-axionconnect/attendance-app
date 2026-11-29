import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { useDragToTrigger } from '@/lib/use-drag-to-trigger';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

type SwipeToDecideProps = {
  children: ReactNode;
  isEnabled: boolean;
  /** Swiped to the right. */
  onApprove: () => void;
  /** Swiped to the left. */
  onReject: () => void;
};

/** How far a row can be pulled to either side, in points. */
const SWIPE_DISTANCE = 112;

/**
 * Lets a row be swiped right to approve or left to reject, revealing which
 * one as it moves. It is a shortcut only: the row keeps its own buttons,
 * which is also how a screen reader makes the same decisions.
 */
export function SwipeToDecide({ children, isEnabled, onApprove, onReject }: SwipeToDecideProps) {
  const { offset, panHandlers } = useDragToTrigger({
    maxRight: SWIPE_DISTANCE,
    maxLeft: SWIPE_DISTANCE,
    isEnabled,
    onRight: onApprove,
    onLeft: onReject,
  });

  return (
    <View>
      <View style={styles.behind} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.side, styles.approve]}>
          <Ionicons name="checkmark" size={22} color={colors.success} />
          <Text style={[styles.label, { color: colors.success }]}>Approve</Text>
        </View>
        <View style={[styles.side, styles.reject]}>
          <Text style={[styles.label, { color: colors.danger }]}>Reject</Text>
          <Ionicons name="close" size={22} color={colors.danger} />
        </View>
      </View>

      <Animated.View {...panHandlers} style={{ transform: [{ translateX: offset }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  behind: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  side: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  approve: {
    backgroundColor: colors.successSoft,
  },
  reject: {
    justifyContent: 'flex-end',
    backgroundColor: colors.dangerSoft,
  },
  label: {
    fontSize: 14,
    fontFamily: fonts.semibold,
  },
});
