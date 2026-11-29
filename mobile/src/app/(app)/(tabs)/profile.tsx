import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { FaceVerificationCard } from '@/components/face-verification-card';
import { RoleBadge } from '@/components/role-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { fetchMyProfile } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { useCurrentMembership } from '@/lib/membership-context';
import { signOut } from '@/lib/sign-out';
import { useAsyncData } from '@/lib/use-async-data';
import { spacing, typography } from '@/theme/tokens';

export default function ProfileScreen() {
  const { data: session } = authClient.useSession();
  const membership = useCurrentMembership();
  const { data: profile, error, isLoading, reload } = useAsyncData(fetchMyProfile);
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);
    // Ends the session on the server and removes the token from the phone.
    // The route guard in app/_layout.tsx then shows the sign-in screen.
    await signOut();
    setIsSigningOut(false);
  }

  return (
    <Screen hasTabBar>
      <Text style={[typography.title, styles.title]} accessibilityRole="header">
        Profile
      </Text>

      <LoadState isLoading={isLoading} error={profile ? null : error} onRetry={reload} />

      {profile && (
        <Card>
          <View style={styles.person}>
            <Avatar fullName={profile.full_name} />
            <View style={styles.personText}>
              <Text style={typography.heading}>{profile.full_name}</Text>
              <Text style={typography.caption}>{session?.user.email}</Text>
            </View>
          </View>
        </Card>
      )}

      <Card>
        <Text style={typography.caption}>Organisation</Text>
        <Text style={typography.heading}>{membership.org_name}</Text>
        <RoleBadge role={membership.role} />
      </Card>

      <FaceVerificationCard />

      <View style={styles.footer}>
        <Button label="Sign out" variant="secondary" onPress={handleSignOut} loading={isSigningOut} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    marginTop: spacing.lg,
  },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  personText: {
    flex: 1,
    gap: spacing.xs,
  },
  footer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
});
