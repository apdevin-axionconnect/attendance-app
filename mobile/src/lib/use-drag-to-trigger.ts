import { useEffect, useState } from 'react';
import { Animated, PanResponder, type PanResponderInstance } from 'react-native';

type DragOptions = {
  /** How far the finger can pull to the right, in points. 0 switches that side off. */
  maxRight: number;
  /** How far the finger can pull to the left, in points. 0 switches that side off. */
  maxLeft: number;
  isEnabled: boolean;
  onRight?: () => void;
  onLeft?: () => void;
};

/** A drag counts once it has covered this share of the way. */
const TRIGGER_SHARE = 0.85;

/** Which side, if either, a drag of `dx` points has triggered when the finger lifts. */
export function dragOutcome(dx: number, limits: { maxLeft: number; maxRight: number }): 'left' | 'right' | null {
  if (limits.maxRight > 0 && dx >= limits.maxRight * TRIGGER_SHARE) return 'right';
  if (limits.maxLeft > 0 && dx <= -limits.maxLeft * TRIGGER_SHARE) return 'left';
  return null;
}

/** A finger must move this many points sideways before it counts as a drag. */
const DRAG_START_DISTANCE = 6;

/**
 * Follows one sideways drag. It is created once per control and lives as
 * long as the control does, so a drag in progress is never interrupted by
 * the screen redrawing. The newest options are handed to it after each draw.
 */
class DragController {
  readonly offset = new Animated.Value(0);
  readonly responder: PanResponderInstance;
  private options: DragOptions;

  constructor(options: DragOptions) {
    this.options = options;
    this.responder = PanResponder.create({
      // Only a mostly sideways move starts a drag, so scrolling the page still works.
      onMoveShouldSetPanResponder: (_event, gesture) =>
        this.options.isEnabled &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy) &&
        Math.abs(gesture.dx) > DRAG_START_DISTANCE,
      onPanResponderMove: (_event, gesture) => {
        const { maxLeft, maxRight } = this.options;
        this.offset.setValue(Math.max(-maxLeft, Math.min(maxRight, gesture.dx)));
      },
      onPanResponderRelease: (_event, gesture) => {
        const outcome = dragOutcome(gesture.dx, this.options);
        if (outcome === 'right') this.options.onRight?.();
        if (outcome === 'left') this.options.onLeft?.();
        this.springBack();
      },
      onPanResponderTerminate: () => this.springBack(),
    });
  }

  setOptions(options: DragOptions) {
    this.options = options;
  }

  private springBack() {
    Animated.spring(this.offset, { toValue: 0, useNativeDriver: true }).start();
  }
}

/**
 * Sideways drag that does something only when pulled nearly all the way.
 * Letting go early springs back and does nothing, which is what makes a
 * slide harder to trigger by accident than a tap.
 *
 * Returns the current offset (to move a view with) and the touch handlers
 * to spread onto that view.
 */
export function useDragToTrigger(options: DragOptions) {
  const [controller] = useState(() => new DragController(options));

  useEffect(() => {
    controller.setOptions(options);
  });

  return { offset: controller.offset, panHandlers: controller.responder.panHandlers };
}
