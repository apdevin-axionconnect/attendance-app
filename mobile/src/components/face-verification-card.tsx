import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { ErrorBanner } from '@/components/ui/error-banner';
import { deleteFaceEnrolment, fetchFaceEnrolment } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { useAsyncData } from '@/lib/use-async-data';
import { typography } from '@/theme/tokens';

/**
 * Profile card for face verification: shows whether the person has
 * enrolled, lets them enrol, and lets them withdraw their consent.
 */
export function FaceVerificationCard() {
  const { data: enrolment, reload } = useAsyncData(fetchFaceEnrolment);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  // Coming back from the enrolment screen shows the new status.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  async function deleteFaceData() {
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteFaceEnrolment();
      await reload();
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : 'Could not delete your face data.');
    }
    setIsDeleting(false);
  }

  const confirmSheet = (
    <ConfirmSheet
      isOpen={isConfirmingDelete}
      title="Delete your face data?"
      message="Your clock-in selfies will no longer be compared with it."
      confirmLabel="Delete face data"
      onCancel={() => setIsConfirmingDelete(false)}
      onConfirm={() => {
        setIsConfirmingDelete(false);
        deleteFaceData();
      }}
    />
  );

  // Nothing is shown until the status is known, to avoid a flicker.
  if (!enrolment) {
    return null;
  }

  return (
    <Card>
      <Text style={typography.heading}>Face verification</Text>
      <ErrorBanner message={deleteError} />

      {enrolment.is_enrolled ? (
        <>
          <Badge label="Enrolled" tone="success" />
          {enrolment.consent_at && (
            <Text style={typography.caption}>You agreed on {formatDay(enrolment.consent_at)}.</Text>
          )}
          <Button
            label="Delete my face data"
            variant="secondary"
            onPress={() => setIsConfirmingDelete(true)}
            loading={isDeleting}
          />
          {confirmSheet}
        </>
      ) : (
        <>
          <Text style={typography.bodyMuted}>
            Optional. Lets your clock-in selfie be checked against your face automatically.
          </Text>
          <Button label="Set up face verification" variant="secondary" onPress={() => router.push('/face-enrol')} />
        </>
      )}
    </Card>
  );
}
