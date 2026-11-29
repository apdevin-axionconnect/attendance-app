import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

export type LiveLocation =
  | { status: 'loading' }
  /** The user said no. canAskAgain is false once the phone will no longer show the prompt. */
  | { status: 'permission-denied'; canAskAgain: boolean }
  /** Permission is fine, but location is switched off in the phone's settings. */
  | { status: 'gps-off' }
  | {
      status: 'ready';
      latitude: number;
      longitude: number;
      /** Radius of uncertainty in metres, or null if the phone did not report one. */
      accuracyM: number | null;
      /** True when a fake-GPS app supplied the position (Android only). */
      isMocked: boolean;
    };

const UPDATE_EVERY_MS = 2000;
const UPDATE_EVERY_METRES = 2;

/**
 * Follows the phone's GPS position while the screen is open.
 *
 * It asks for permission, checks that location is switched on, then keeps
 * the position up to date. Every way this can fail has its own status, so
 * screens can show a helpful message instead of crashing.
 */
export function useLiveLocation(): { location: LiveLocation; retry: () => void } {
  const [location, setLocation] = useState<LiveLocation>({ status: 'loading' });
  // Increasing this number restarts the effect below.
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    let isCurrent = true;
    let watcher: Location.LocationSubscription | null = null;

    async function startWatching() {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!isCurrent) return;
      if (!permission.granted) {
        setLocation({ status: 'permission-denied', canAskAgain: permission.canAskAgain });
        return;
      }

      const isGpsOn = await Location.hasServicesEnabledAsync();
      if (!isCurrent) return;
      if (!isGpsOn) {
        setLocation({ status: 'gps-off' });
        return;
      }

      const newWatcher = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: UPDATE_EVERY_MS,
          distanceInterval: UPDATE_EVERY_METRES,
        },
        (position) => {
          if (!isCurrent) return;
          setLocation({
            status: 'ready',
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyM: position.coords.accuracy,
            isMocked: position.mocked ?? false,
          });
        },
      );

      // The screen may have closed while the watcher was starting.
      if (isCurrent) {
        watcher = newWatcher;
      } else {
        newWatcher.remove();
      }
    }

    // GPS can be switched off between the check and the first position.
    startWatching().catch(() => {
      if (isCurrent) setLocation({ status: 'gps-off' });
    });

    return () => {
      isCurrent = false;
      watcher?.remove();
    };
  }, [attempt]);

  // The user may have changed a setting while the app was in the background.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') {
        retry();
      }
    });
    return () => subscription.remove();
  }, [retry]);

  return { location, retry };
}
