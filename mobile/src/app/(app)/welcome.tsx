import { Ionicons } from '@expo/vector-icons';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthHeader } from '@/components/auth-header';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { authClient } from '@/lib/auth-client';
import { colors, radius, spacing, typography } from '@/theme/tokens';

type IoniconName = keyof typeof Ionicons.glyphMap;

/** First screen after sign-up: the user either starts an organisation or joins one. */
export default function WelcomeScreen() {
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);
    await authClient.signOut();
    setIsSigningOut(false);
  }

  return (
    <Screen>
      <AuthHeader title="Set up your workplace" subtitle="Choose how you want to get started." />

      <View style={styles.choices}>
        <ChoiceCard
          icon="business-outline"
          title="Create an organisation"
          description="For owners and managers. You become the admin and invite your team."
          href="/create-organisation"
        />
        <ChoiceCard
          icon="key-outline"
          title="Join with a code"
          description="For staff. Enter the invite code your admin shared with you."
          href="/join-organisation"
        />
      </View>

      <View style={styles.footer}>
        <Button label="Sign out" variant="secondary" onPress={handleSignOut} loading={isSigningOut} />
      </View>
    </Screen>
  );
}

type ChoiceCardProps = {
  icon: IoniconName;
  title: string;
  description: string;
  href: Href;
};

function ChoiceCard({ icon, title, description, href }: ChoiceCardProps) {
  return (
    <Pressable
      onPress={() => router.push(href)}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
      <View style={styles.iconTile}>
        <Ionicons name={icon} size={24} color={colors.primary} />
      </View>
      <View style={styles.cardText}>
        <Text style={typography.heading}>{title}</Text>
        <Text style={typography.caption}>{description}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.placeholder} />
    </Pressable>
  );
}

const ICON_TILE_SIZE = 48;

const styles = StyleSheet.create({
  choices: {
    gap: spacing.md,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardPressed: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  iconTile: {
    width: ICON_TILE_SIZE,
    height: ICON_TILE_SIZE,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: {
    flex: 1,
    gap: spacing.xs,
  },
  footer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
});
