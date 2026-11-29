import { Stack } from 'expo-router';

import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { MembershipProvider, useMembership } from '@/lib/membership-context';

/**
 * Layout for signed-in users. It loads the user's membership first, then
 * shows one of two areas:
 *   - no organisation yet: the welcome, create and join screens
 *   - in an organisation: the tabs (which differ for admins and staff)
 */
export default function AppLayout() {
  return (
    <MembershipProvider
      loadingView={
        <Screen>
          <LoadState isLoading error={null} onRetry={doNothing} />
        </Screen>
      }
      renderError={(message, retry) => (
        <Screen>
          <LoadState isLoading={false} error={message} onRetry={retry} />
        </Screen>
      )}>
      <AppScreens />
    </MembershipProvider>
  );
}

function AppScreens() {
  const { membership } = useMembership();
  const hasOrganisation = membership !== null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={hasOrganisation}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="add-site" />
        <Stack.Screen name="site/[siteId]" />
      </Stack.Protected>

      <Stack.Protected guard={!hasOrganisation}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="create-organisation" />
        <Stack.Screen name="join-organisation" />
      </Stack.Protected>
    </Stack>
  );
}

function doNothing() {}
