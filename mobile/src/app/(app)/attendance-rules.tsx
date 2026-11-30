import { useState } from 'react';
import { Text } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChipGroup } from '@/components/ui/chip-group';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { TextField } from '@/components/ui/text-field';
import { type AttendanceRules, fetchAttendanceRules, saveAttendanceRules } from '@/lib/api';
import { useAsyncData } from '@/lib/use-async-data';
import { validateWholeNumber } from '@/lib/validation';
import { typography } from '@/theme/tokens';

const FACE_MISMATCH_CHOICES: { value: AttendanceRules['face_mismatch_action']; label: string }[] = [
  { value: 'flag', label: 'Send to an admin to review' },
  { value: 'reject', label: 'Turn the punch down at once' },
];

/**
 * Admin screen: the rules that decide how a day is judged. They apply to
 * days summarised from now on; a month already closed keeps its figures
 * until "Update figures now" is tapped on Reports.
 */
export default function AttendanceRulesScreen() {
  const { data: saved, error, isLoading, reload } = useAsyncData(fetchAttendanceRules);

  if (!saved) {
    return (
      <Screen>
        <BackButton />
        <ScreenTitle title="Attendance rules" />
        <LoadState isLoading={isLoading} error={error} onRetry={reload} />
      </Screen>
    );
  }
  // Keyed on the saved values, so the form starts again from them after each save.
  return <RulesForm key={JSON.stringify(saved)} saved={saved} onSaved={reload} />;
}

function RulesForm({ saved, onSaved }: { saved: AttendanceRules; onSaved: () => void }) {
  const [halfDayPercent, setHalfDayPercent] = useState(String(saved.half_day_percent));
  const [overtimeGrace, setOvertimeGrace] = useState(String(saved.overtime_grace_minutes));
  const [faceMismatchAction, setFaceMismatchAction] = useState(saved.face_mismatch_action);
  const [halfDayError, setHalfDayError] = useState<string | null>(null);
  const [overtimeError, setOvertimeError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [wasSaved, setWasSaved] = useState(false);

  async function handleSave() {
    const newHalfDayError = validateWholeNumber(halfDayPercent, 10, 90);
    const newOvertimeError = validateWholeNumber(overtimeGrace, 0, 120);
    setHalfDayError(newHalfDayError);
    setOvertimeError(newOvertimeError);
    setSaveError(null);
    setWasSaved(false);
    if (newHalfDayError || newOvertimeError) {
      return;
    }

    setIsSaving(true);
    try {
      await saveAttendanceRules({
        half_day_percent: Number(halfDayPercent),
        overtime_grace_minutes: Number(overtimeGrace),
        face_mismatch_action: faceMismatchAction,
      });
      setWasSaved(true);
      onSaved();
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : 'Could not save the rules.');
    }
    setIsSaving(false);
  }

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="Attendance rules" subtitle="These decide how each person's day is judged." />

      <ErrorBanner message={saveError} />

      <Card>
        <Text style={typography.heading}>Half day</Text>
        <Text style={typography.bodyMuted}>
          A day counts as a half day when less than this share of the shift was worked.
        </Text>
        <TextField
          label="Share of the shift, in percent (10 to 90)"
          value={halfDayPercent}
          onChangeText={setHalfDayPercent}
          error={halfDayError}
          keyboardType="number-pad"
          maxLength={2}
        />
      </Card>

      <Card>
        <Text style={typography.heading}>Overtime</Text>
        <Text style={typography.bodyMuted}>
          Staying a few minutes late is not overtime. Beyond this many minutes, all the extra time counts.
        </Text>
        <TextField
          label="Minutes allowed before overtime (0 to 120)"
          value={overtimeGrace}
          onChangeText={setOvertimeGrace}
          error={overtimeError}
          keyboardType="number-pad"
          maxLength={3}
        />
      </Card>

      <Card>
        <Text style={typography.heading}>When a selfie does not match</Text>
        <Text style={typography.bodyMuted}>
          This applies to people who have set up face verification. If the face check cannot run, the punch is always
          kept for review, so nobody is locked out by a fault.
        </Text>
        <ChipGroup options={FACE_MISMATCH_CHOICES} selected={faceMismatchAction} onSelect={setFaceMismatchAction} />
      </Card>

      <Button label="Save rules" onPress={handleSave} loading={isSaving} />
      {wasSaved && (
        <Text style={typography.caption} accessibilityLiveRegion="polite">
          Saved. The rules apply to days summarised from now on.
        </Text>
      )}
    </Screen>
  );
}
