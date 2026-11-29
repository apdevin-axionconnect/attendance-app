import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { LocationProblem } from '@/components/location-problem';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChipGroup } from '@/components/ui/chip-group';
import { ErrorBanner } from '@/components/ui/error-banner';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { TextField } from '@/components/ui/text-field';
import { createSite } from '@/lib/api';
import { formatDistance, WEAK_SIGNAL_ACCURACY_M } from '@/lib/geo';
import { useLiveLocation } from '@/lib/use-live-location';
import { MAX_RADIUS_M, MIN_RADIUS_M, validateRadius, validateSiteName } from '@/lib/validation';
import { colors, spacing, typography } from '@/theme/tokens';

const RADIUS_SHORTCUTS = [
  { value: '50', label: '50 m' },
  { value: '100', label: '100 m' },
  { value: '200', label: '200 m' },
  { value: '500', label: '500 m' },
] as const;

const DEFAULT_RADIUS = '100';

/** Admin screen: create a site centred on where the admin is standing right now. */
export default function AddSiteScreen() {
  const { location, retry } = useLiveLocation();
  const [name, setName] = useState('');
  const [radiusText, setRadiusText] = useState(DEFAULT_RADIUS);
  const [nameError, setNameError] = useState<string | null>(null);
  const [radiusError, setRadiusError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSave() {
    if (location.status !== 'ready') {
      return;
    }

    const newNameError = validateSiteName(name);
    const newRadiusError = validateRadius(radiusText);
    setNameError(newNameError);
    setRadiusError(newRadiusError);
    setFormError(null);
    if (newNameError || newRadiusError) {
      return;
    }

    setIsSubmitting(true);
    try {
      await createSite({
        name: name.trim(),
        latitude: location.latitude,
        longitude: location.longitude,
        radius_m: Number(radiusText.trim()),
      });
      router.back();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save the site.');
      setIsSubmitting(false);
    }
  }

  const hasWeakSignal =
    location.status === 'ready' && location.accuracyM !== null && location.accuracyM > WEAK_SIGNAL_ACCURACY_M;

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="Add a site" subtitle="Stand at the centre of the workplace. Your current position becomes the site's centre." />

      <LocationProblem location={location} onRetry={retry} />

      {location.status === 'loading' && (
        <Card>
          <View style={styles.finding}>
            <ActivityIndicator color={colors.primary} />
            <Text style={typography.bodyMuted}>Finding your location…</Text>
          </View>
        </Card>
      )}

      {location.status === 'ready' && (
        <>
          <Card>
            <Text style={typography.caption}>Site centre (your position now)</Text>
            <Text style={typography.heading}>
              {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
            </Text>
            {location.accuracyM !== null && (
              <Text style={hasWeakSignal ? styles.weakSignal : typography.caption}>
                {hasWeakSignal
                  ? `Weak GPS signal (accurate to about ${formatDistance(location.accuracyM)}). Move outdoors for a better fix.`
                  : `Accurate to about ${formatDistance(location.accuracyM)}`}
              </Text>
            )}
          </Card>

          <View style={styles.form}>
            <ErrorBanner message={formError} />
            <TextField
              label="Site name"
              value={name}
              onChangeText={setName}
              error={nameError}
              placeholder="Main shop"
              autoCapitalize="words"
              returnKeyType="next"
            />
            <TextField
              label={`Radius in metres (${MIN_RADIUS_M} to ${MAX_RADIUS_M})`}
              value={radiusText}
              onChangeText={setRadiusText}
              error={radiusError}
              keyboardType="number-pad"
              returnKeyType="done"
            />
            <ChipGroup options={RADIUS_SHORTCUTS} selected={radiusText} onSelect={setRadiusText} />
            <Text style={typography.caption}>
              Staff inside this distance of the centre are accepted. Others are flagged for you to review.
            </Text>
            <Button label="Save site" onPress={handleSave} loading={isSubmitting} />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  finding: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  form: {
    gap: spacing.md,
  },
  weakSignal: {
    ...typography.caption,
    color: colors.warning,
  },
});
