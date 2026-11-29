import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorBanner } from '@/components/ui/error-banner';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { deleteSelfie, findSelfie, saveCompressedSelfie } from '@/lib/punches/selfie-files';
import { uploadJpeg } from '@/lib/upload-image';
import { colors, radius, spacing, typography } from '@/theme/tokens';

const CONSENT_POINTS = [
  'One photo of your face is taken now and turned into a set of numbers.',
  'Only those numbers are stored. The photo itself is deleted straight away.',
  'Each clock-in selfie is compared with them. A mismatch is shown to your admin to review; it never blocks you from clocking in.',
  'You can withdraw at any time from your Profile, which deletes the numbers.',
];

/**
 * Face enrolment (Exercise 9): first the person reads what will happen and
 * agrees, and only then does the camera open for the enrolment photo.
 */
export default function FaceEnrolScreen() {
  const [hasConsented, setHasConsented] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function handleCapture() {
    if (isSaving || !cameraRef.current) {
      return;
    }
    setIsSaving(true);
    setSaveError(null);

    let photoFileName: string | null = null;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      photoFileName = await saveCompressedSelfie(photo.uri, Crypto.randomUUID());
      const photoUri = findSelfie(photoFileName);
      if (!photoUri) {
        throw new Error('The photo could not be saved. Please try again.');
      }
      // "consent=yes" records that the person agreed on the screen before this one.
      await uploadJpeg('POST', '/api/face/enrol?consent=yes', photoUri);
      router.back();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not enrol your face. Please try again.');
      setIsSaving(false);
    } finally {
      // The enrolment photo is never kept, on the phone or on the server.
      if (photoFileName) {
        deleteSelfie(photoFileName);
      }
    }
  }

  if (!hasConsented) {
    return (
      <Screen>
        <BackButton />
        <ScreenTitle title="Face verification" subtitle="Please read this before you decide." />
        <Card>
          {CONSENT_POINTS.map((point) => (
            <View key={point} style={styles.point}>
              <Text style={styles.bullet}>•</Text>
              <Text style={[typography.body, styles.pointText]}>{point}</Text>
            </View>
          ))}
        </Card>
        <Button label="I agree, continue" onPress={() => setHasConsented(true)} />
        <Button label="Not now" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  const isCameraAllowed = cameraPermission?.granted === true;

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="Enrol your face" subtitle="Face the camera in good light, without a mask or sunglasses." />
      <ErrorBanner message={saveError} />

      {cameraPermission && !isCameraAllowed && (
        <Card>
          <Text style={typography.heading}>Camera access is off</Text>
          <Text style={typography.bodyMuted}>The camera is needed to take your enrolment photo.</Text>
          {cameraPermission.canAskAgain ? (
            <Button label="Allow camera" onPress={requestCameraPermission} />
          ) : (
            <Button label="Open phone settings" onPress={() => Linking.openSettings()} />
          )}
        </Card>
      )}

      {isCameraAllowed && (
        <>
          <View style={styles.cameraFrame}>
            <CameraView ref={cameraRef} style={styles.camera} facing="front" />
          </View>
          <Pressable
            onPress={handleCapture}
            disabled={isSaving}
            accessibilityRole="button"
            accessibilityLabel="Take enrolment photo"
            accessibilityState={{ disabled: isSaving, busy: isSaving }}
            style={[styles.shutter, isSaving && styles.shutterDisabled]}>
            {isSaving ? <ActivityIndicator color={colors.onPrimary} /> : <View style={styles.shutterInner} />}
          </Pressable>
        </>
      )}
    </Screen>
  );
}

const SHUTTER_SIZE = 76;

const styles = StyleSheet.create({
  point: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  bullet: {
    ...typography.body,
    color: colors.primary,
  },
  pointText: {
    flex: 1,
  },
  cameraFrame: {
    aspectRatio: 3 / 4,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
  },
  camera: {
    flex: 1,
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
