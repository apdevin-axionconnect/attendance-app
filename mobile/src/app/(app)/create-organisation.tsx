import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { ErrorBanner } from '@/components/ui/error-banner';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { createOrganisation } from '@/lib/api';
import { useMembership } from '@/lib/membership-context';
import { validateOrganisationName } from '@/lib/validation';
import { spacing, typography } from '@/theme/tokens';

export default function CreateOrganisationScreen() {
  const { reloadMembership } = useMembership();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Remembered so that pressing the button again after a failed refresh
  // does not create a second organisation.
  const [isCreated, setIsCreated] = useState(false);

  async function handleCreate() {
    const newNameError = validateOrganisationName(name);
    setNameError(newNameError);
    setFormError(null);
    if (newNameError) {
      return;
    }

    setIsSubmitting(true);
    try {
      if (!isCreated) {
        // The phone's own timezone, such as "Asia/Kolkata". The server uses it to
        // decide what "today" means for this organisation.
        await createOrganisation(name.trim(), Intl.DateTimeFormat().resolvedOptions().timeZone);
        setIsCreated(true);
      }
      // The user is now an admin. Reloading the membership makes the guard
      // in app/(app)/_layout.tsx swap these screens for the admin tabs.
      await reloadMembership();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not create the organisation.');
      setIsSubmitting(false);
    }
  }

  return (
    <Screen>
      <BackButton />

      <View style={styles.header}>
        <Text style={typography.title} accessibilityRole="header">
          Create an organisation
        </Text>
        <Text style={typography.bodyMuted}>
          You will be its admin. Next you add your first site, then invite your team from Manage.
        </Text>
      </View>

      <View style={styles.form}>
        <ErrorBanner message={formError} />
        <TextField
          label="Organisation name"
          value={name}
          onChangeText={setName}
          error={nameError}
          placeholder="Sunrise Bakery"
          autoCapitalize="words"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={handleCreate}
        />
        <Button label="Create organisation" onPress={handleCreate} loading={isSubmitting} />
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
