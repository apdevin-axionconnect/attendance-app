import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { authClient } from '@/lib/auth-client';

// Keep the splash screen up until we know whether the user is signed in,
// so the sign-in screen never flashes for someone who already is.
SplashScreen.preventAutoHideAsync();

/**
 * Root layout and route guard.
 *
 * Signed-in users can only reach the (app) screens and signed-out users
 * only the (auth) screens. When the session changes, Expo Router moves the
 * user to the right group automatically.
 */
export default function RootLayout() {
  const { data: session, isPending } = authClient.useSession();
  const isSignedIn = Boolean(session);

  useEffect(() => {
    if (!isPending) {
      SplashScreen.hideAsync();
    }
  }, [isPending]);

  // The Stack stays mounted while a session check is pending. Unmounting it
  // would throw away whatever the user has typed into a form.
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={isSignedIn}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>

        <Stack.Protected guard={!isSignedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
