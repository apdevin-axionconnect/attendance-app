import * as Haptics from 'expo-haptics';

/**
 * Short vibrations that confirm a punch without looking at the screen.
 * A phone with vibration switched off simply ignores them, and a failure
 * here must never get in the way of the punch itself, so errors are dropped.
 */

/** One light tap: the punch was saved. */
export function tapSuccess() {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(ignore);
}

/** A double tap: the punch could not be saved. */
export function tapError() {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(ignore);
}

function ignore() {}
