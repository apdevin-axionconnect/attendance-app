import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { LocationProblem } from '@/components/location-problem';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorBanner } from '@/components/ui/error-banner';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { usePunches } from '@/lib/punches/punches-context';
import { saveCompressedSelfie } from '@/lib/punches/selfie-files';
import { PUNCH_ACTION_LABELS, type PunchType } from '@/lib/punches/types';
import { useLiveLocation } from '@/lib/use-live-location';
import { colors, radius, spacing, typography } from '@/theme/tokens';

/**
 * Selfie step of clocking in or out (Exercise 4).
 *
 * In order: take the photo, shrink it, give the punch its unique id, read
 * the GPS position, then hand everything to the punch repository, which
 * stores it on the phone and delivers it to the server.
 */
export default function CaptureScreen() {
  const { type, siteId } = useLocalSearchParams<{ type: PunchType; siteId: string }>();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const { location, retry: retryLocation } = useLiveLocation();
  const { recordPunch } = usePunches();
  const cameraRef = useRef<CameraView>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function handleCapture() {
    // isSaving also guards against a double tap creating two punches.
    if (isSaving || location.status !== 'ready' || !cameraRef.current) {
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      const clientEventId = Crypto.randomUUID();
      const selfieUri = await saveCompressedSelfie(photo.uri, clientEventId);

      await recordPunch({
        clientEventId,
        siteId,
        type,
        deviceTime: new Date().toISOString(),
        latitude: location.latitude,
        longitude: location.longitude,
        accuracyM: location.accuracyM,
        isMock: location.isMocked,
        selfieUri,
      });
      router.back();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save. Please try again.');
      setIsSaving(false);
    }
  }

  const isCameraAllowed = cameraPermission?.granted === true;
  const isReady = isCameraAllowed && location.status === 'ready';

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title={PUNCH_ACTION_LABELS[type]} subtitle="Take a quick selfie to confirm it is you." />

      <ErrorBanner message={saveError} />
      <LocationProblem location={location} onRetry={retryLocation} />

      {cameraPermission && !isCameraAllowed && (
        <Card>
          <Text style={typography.heading}>Camera access is off</Text>
          <Text style={typography.bodyMuted}>
            A selfie is needed each time you clock in or out. The photo is only shared with your admins.
          </Text>
          {cameraPermission.canAskAgain ? (
            <Button label="Allow camera" onPress={requestCameraPermission} />
          ) : (
            <Button label="Open phone settings" onPress={() => Linking.openSettings()} />
          )}
        </Card>
      )}

      {isCameraAllowed && (
        <View style={styles.cameraFrame}>
          <CameraView ref={cameraRef} style={styles.camera} facing="front" />
        </View>
      )}

      {isCameraAllowed && location.status === 'loading' && (
        <Text style={[typography.caption, styles.centred]}>Finding your location…</Text>
      )}

      {isCameraAllowed && (
        <Pressable
          onPress={handleCapture}
          disabled={!isReady || isSaving}
          accessibilityRole="button"
          accessibilityLabel={`Take selfie and ${PUNCH_ACTION_LABELS[type].toLowerCase()}`}
          accessibilityState={{ disabled: !isReady || isSaving, busy: isSaving }}
          style={[styles.shutter, (!isReady || isSaving) && styles.shutterDisabled]}>
          {isSaving ? <ActivityIndicator color={colors.onPrimary} /> : <View style={styles.shutterInner} />}
        </Pressable>
      )}
    </Screen>
  );
}

const SHUTTER_SIZE = 76;

const styles = StyleSheet.create({
  cameraFrame: {
    aspectRatio: 3 / 4,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
  },
  camera: {
    flex: 1,
  },
  centred: {
    textAlign: 'center',
  },
  shutter: {
    alignSelf: 'center',
    width: SHUTTER_SIZE,
    height: SHUTTER_SIZE,
    borderRadius: SHUTTER_SIZE / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterDisabled: {
    opacity: 0.5,
  },
  shutterInner: {
    width: SHUTTER_SIZE - spacing.md,
    height: SHUTTER_SIZE - spacing.md,
    borderRadius: SHUTTER_SIZE / 2,
    borderWidth: 3,
    borderColor: colors.onPrimary,
  },
});
