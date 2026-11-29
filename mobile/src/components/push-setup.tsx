import { router } from 'expo-router';
import { useEffect } from 'react';

import { listenForNotificationTaps, registerForPushNotifications } from '@/lib/push-notifications';

/**
 * Invisible component that switches push notifications on for a signed-in
 * member: it registers the phone, and opens the right screen when a
 * notification is tapped. It draws nothing.
 */
export function PushSetup() {
  useEffect(() => {
    let stopListening = () => {};
    let isMounted = true;

    // A failure here (no permission, no network) must never break the app.
    registerForPushNotifications().catch(() => {});

    listenForNotificationTaps((screen) => router.push(screen))
      .then((stop) => {
        if (isMounted) {
          stopListening = stop;
        } else {
          stop();
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      stopListening();
    };
  }, []);

  return null;
}
