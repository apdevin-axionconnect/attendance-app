import { authClient } from './auth-client';
import { unregisterFromPushNotifications } from './push-notifications';

/**
 * Signs the user out of this phone. Every "Sign out" button calls this.
 *
 * Order matters: the push token is removed first, while the session can
 * still prove who is asking. Then the session is ended on the server and
 * its token is deleted from the phone, and the route guard in
 * app/_layout.tsx shows the sign-in screen.
 */
export async function signOut(): Promise<void> {
  await unregisterFromPushNotifications();
  await authClient.signOut();
}
