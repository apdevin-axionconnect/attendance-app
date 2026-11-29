import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { ErrorBanner } from '@/components/ui/error-banner';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { joinOrganisation } from '@/lib/api';
import { useMembership } from '@/lib/membership-context';
import { validateInviteCode } from '@/lib/validation';
import { spacing, typography } from '@/theme/tokens';

export default function JoinOrganisationScreen() {
  const { reloadMembership } = useMembership();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleJoin() {
    const newCodeError = validateInviteCode(code);
    setCodeError(newCodeError);
    setFormError(null);
    if (newCodeError) {
      return;
    }

    setIsSubmitting(true);
    try {
      // A wrong code is rejected by the server with a message we show below.
      await joinOrganisation(code.trim());
      // The user is now staff. Reloading the membership makes the guard in
      // app/(app)/_layout.tsx swap these screens for the staff tabs.
      await reloadMembership();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not join the organisation.');
      setIsSubmitting(false);
    }
  }

  return (
    <Screen>
      <BackButton />

      <View style={styles.header}>
        <Text style={typography.title} accessibilityRole="header">
          Join with a code
        </Text>
        <Text style={typography.bodyMuted}>
          Ask your admin for the invite code. They can find it under Manage, then Team.
        </Text>
      </View>

      <View style={styles.form}>
        <ErrorBanner message={formError} />
        <TextField
          label="Invite code"
          value={code}
          onChangeText={setCode}
          error={codeError}
          placeholder="AB12CD34"
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={handleJoin}
        />
        <Button label="Join organisation" onPress={handleJoin} loading={isSubmitting} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.sm,
  },
  form: {
    gap: spacing.md,
  },
});
