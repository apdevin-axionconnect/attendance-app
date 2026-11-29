import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { LocationProblem } from '@/components/location-problem';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { canPunch } from '@/lib/punches/punch-state';
import { usePunches } from '@/lib/punches/punches-context';
import { saveCompressedSelfie } from '@/lib/punches/selfie-files';
import { currentWorkState } from '@/lib/punches/today';
import { PUNCH_ACTION_LABELS, type PunchType } from '@/lib/punches/types';
import { useLiveLocation } from '@/lib/use-live-location';
import { colors, radius, spacing, typography } from '@/theme/tokens';

/** The only punches this screen makes: the two that need a selfie. */
const SELFIE_PUNCH_TYPES: PunchType[] = ['in', 'out'];

/**
 * Selfie step of clocking in or out (Exercise 4).
 *
 * In order: take the photo, shrink it, give the punch its unique id, read
 * the GPS position, then hand everything to the punch repository, which
 * stores it on the phone and delivers it to the server.
 */
export default function CaptureScreen() {
  const params = useLocalSearchParams<{ type?: string; siteId?: string }>();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const { location, retry: retryLocation } = useLiveLocation();
  const { today, isLoaded, recordPunch } = usePunches();
  const cameraRef = useRef<CameraView>(null);
  // A ref, not state: it changes the instant the shutter is tapped, so a
  // second tap in the same moment is ignored and cannot make a second punch.
  const isCapturingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // This screen can be opened by a link from outside the app, so what the
  // address asks for is checked rather than trusted: it must be a clock-in
  // or clock-out, and one that is valid for the person's state right now.
  const type = SELFIE_PUNCH_TYPES.find((allowedType) => allowedType === params.type);
  const siteId = params.siteId;
  const isValidRequest =
    type !== undefined && siteId !== undefined && isLoaded && canPunch(currentWorkState(today), type);

  async function handleCapture() {
    if (isCapturingRef.current || !type || !siteId || location.status !== 'ready' || !cameraRef.current) {
      return;
    }
    isCapturingRef.current = true;
    setIsSaving(true);
    setSaveError(null);

    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      const clientEventId = Crypto.randomUUID();
      const selfieFileName = await saveCompressedSelfie(photo.uri, clientEventId);

      await recordPunch({
        clientEventId,
        siteId,
        type,
        deviceTime: new Date().toISOString(),
        latitude: location.latitude,
        longitude: location.longitude,
        accuracyM: location.accuracyM,
        isMock: location.isMocked,
        selfieFileName,
      });
      router.back();
    } catch {
      setSaveError('Could not take the photo. Please try again.');
      setIsSaving(false);
      isCapturingRef.current = false;
    }
  }

  // While saving, the punch has just been recorded, which changes the state
  // and would make this same request look invalid. The camera stays up until
  // the screen closes.
  if (!isValidRequest && !isSaving) {
    return (
      <Screen>
        <BackButton />
        {isLoaded ? (
          <EmptyState
            icon="alert-circle-outline"
            title="Nothing to do here"
            message="Go back to Home and use the clock buttons there."
          />
        ) : (
          <ActivityIndicator color={colors.primary} accessibilityLabel="Loading" />
        )}
      </Screen>
    );
  }

  const actionLabel = type ? PUNCH_ACTION_LABELS[type] : '';
  const isCameraAllowed = cameraPermission?.granted === true;
  const isReady = isCameraAllowed && location.status === 'ready';

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title={actionLabel} subtitle="Take a quick selfie to confirm it is you." />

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
          accessibilityLabel={`Take selfie and ${actionLabel.toLowerCase()}`}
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
