import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { TextField } from '@/components/ui/text-field';
import { createExportKey, type ExportKey, fetchExportKeys, revokeExportKey } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { useAsyncData } from '@/lib/use-async-data';
import { colors, fonts, radius, spacing, typography } from '@/theme/tokens';

/**
 * Admin screen: keys that let a payroll or HR system read the
 * organisation's timesheets. A key is shown once, when it is made. After
 * that only its name and last four characters are kept, so a lost key is
 * replaced, not looked up.
 */
export default function ExportKeysScreen() {
  const { data: keys, error, isLoading, reload } = useAsyncData(fetchExportKeys);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  // The key just made. It leaves the screen, and this app, when the person moves on.
  const [newKey, setNewKey] = useState<string | null>(null);
  const [keyToRevoke, setKeyToRevoke] = useState<ExportKey | null>(null);

  async function handleCreate() {
    const newNameError = name.trim().length === 0 ? 'Give the key a name, such as the system that will use it.' : null;
    setNameError(newNameError);
    setActionError(null);
    if (newNameError) {
      return;
    }

    setIsCreating(true);
    try {
      const created = await createExportKey(name.trim());
      setNewKey(created.key);
      setName('');
      await reload();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Could not create the key.');
    }
    setIsCreating(false);
  }

  async function handleRevoke(key: ExportKey) {
    setActionError(null);
    try {
      await revokeExportKey(key.id);
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Could not switch the key off.');
    }
    await reload();
  }

  return (
    <Screen>
      <BackButton />
      <ScreenTitle
        title="Export keys"
        subtitle="A key lets your payroll or HR system read this organisation's timesheets. It cannot change anything."
      />

      <ErrorBanner message={actionError} />

      {newKey && (
        <Card>
          <Text style={typography.heading}>Copy this key now</Text>
          <Text style={typography.bodyMuted}>It is shown only this once. If it is lost, switch it off and make a new one.</Text>
          <Text style={styles.key} selectable accessibilityLabel={`New key ${newKey}`}>
            {newKey}
          </Text>
          <Button label="Share key" onPress={() => Share.share({ message: newKey })} />
          <Button label="I have saved it" variant="secondary" onPress={() => setNewKey(null)} />
        </Card>
      )}

      <Card>
        <Text style={typography.heading}>New key</Text>
        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          error={nameError}
          placeholder="Payroll"
          maxLength={60}
        />
        <Button label="Create key" onPress={handleCreate} loading={isCreating} />
      </Card>

      <Text style={typography.heading}>Keys in use</Text>
      <LoadState isLoading={isLoading} error={keys ? null : error} onRetry={reload} />

      {keys && keys.length === 0 && (
        <EmptyState icon="key-outline" title="No keys yet" message="No other system can read your timesheets." />
      )}

      {keys?.map((key) => (
        <Card key={key.id}>
          <View>
            <Text style={typography.heading}>{key.name}</Text>
            <Text style={typography.caption}>
              Ends in {key.key_ending} · made {formatDay(key.created_at)} ·{' '}
              {key.last_used_at ? `last used ${formatDay(key.last_used_at)}` : 'never used'}
            </Text>
          </View>
          <Button label={`Switch off ${key.name}`} variant="danger" onPress={() => setKeyToRevoke(key)} />
        </Card>
      ))}

      <ConfirmSheet
        isOpen={keyToRevoke !== null}
        title={`Switch off ${keyToRevoke?.name ?? 'this key'}?`}
        message="The system using it will stop receiving timesheets at once. This cannot be undone."
        confirmLabel="Switch off"
        cancelLabel="Keep"
        onCancel={() => setKeyToRevoke(null)}
        onConfirm={() => {
          if (keyToRevoke) handleRevoke(keyToRevoke);
          setKeyToRevoke(null);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  key: {
    fontSize: 15,
    fontFamily: fonts.semibold,
    color: colors.text,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMuted,
  },
});
