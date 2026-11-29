import { type ErrorBoundaryProps, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { authClient } from '@/lib/auth-client';

// Keep the splash screen up until we know whether the user is signed in,
// so the sign-in screen never flashes for someone who already is.
SplashScreen.preventAutoHideAsync();

/**
 * App-wide error boundary (Exercise 10). Expo Router shows this instead of
 * a blank or frozen screen when any screen crashes while drawing, and
 * "Try again" redraws the screen that failed.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <Screen>
      <EmptyState
        icon="warning-outline"
        title="Something went wrong"
        message="The app hit an unexpected problem. Your saved punches are safe on this phone."
      />
      <Button label="Try again" onPress={retry} />
    </Screen>
  );
}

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

  // Hidden once we know either way. A session saved on the phone is known at
  // once, even while the check with the server is still running, so someone
  // on a dead connection is not left staring at the splash screen.
  const isSessionKnown = !isPending || isSignedIn;
  useEffect(() => {
    if (isSessionKnown) {
      SplashScreen.hideAsync();
    }
  }, [isSessionKnown]);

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
