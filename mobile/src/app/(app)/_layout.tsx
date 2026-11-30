import { Stack } from 'expo-router';

import { PushSetup } from '@/components/push-setup';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { authClient } from '@/lib/auth-client';
import { MembershipProvider, useMembership } from '@/lib/membership-context';
import { PunchesProvider } from '@/lib/punches/punches-context';
import { screenOptions } from '@/theme/tokens';

/**
 * Layout for signed-in users. It loads the user's membership first, then
 * shows one of two areas:
 *   - no organisation yet: the welcome, create and join screens
 *   - in an organisation: the tabs (which differ for admins and staff) and
 *     the screens opened from them
 */
export default function AppLayout() {
  const { data: session } = authClient.useSession();

  // The guard in app/_layout.tsx only shows this layout to signed-in users,
  // so this is only ever true for an instant while signing out.
  if (!session) {
    return null;
  }

  return (
    <MembershipProvider
      userId={session.user.id}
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
      <AppScreens userId={session.user.id} />
    </MembershipProvider>
  );
}

function AppScreens({ userId }: { userId: string }) {
  const { membership } = useMembership();
  const hasOrganisation = membership !== null;

  const screens = (
    <Stack screenOptions={screenOptions}>
      <Stack.Protected guard={hasOrganisation}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="capture" />
        <Stack.Screen name="team" />
        <Stack.Screen name="sites" />
        <Stack.Screen name="add-site" />
        <Stack.Screen name="site/[siteId]" />
        <Stack.Screen name="flagged" />
        <Stack.Screen name="member-day/[membershipId]" />
        <Stack.Screen name="shifts" />
        <Stack.Screen name="add-shift" />
        <Stack.Screen name="shift/[shiftId]" />
        <Stack.Screen name="reports" />
        <Stack.Screen name="leave-approvals" />
        <Stack.Screen name="face-enrol" />
        <Stack.Screen name="my-attendance" />
        <Stack.Screen name="corrections" />
        <Stack.Screen name="correction-approvals" />
        <Stack.Screen name="export-keys" />
        <Stack.Screen name="attendance-rules" />
        <Stack.Screen name="contractors" />
        <Stack.Screen name="contractor/[contractorId]" />
      </Stack.Protected>

      <Stack.Protected guard={!hasOrganisation}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="create-organisation" />
        <Stack.Screen name="join-organisation" />
      </Stack.Protected>
    </Stack>
  );

  // Punches only exist inside an organisation, so the punch queue and its
  // sync worker run only for members.
  if (hasOrganisation) {
    return (
      <PunchesProvider userId={userId}>
        <PushSetup />
        {screens}
      </PunchesProvider>
    );
  }
  return screens;
}

function doNothing() {}
