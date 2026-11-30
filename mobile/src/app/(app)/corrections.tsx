import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChipGroup } from '@/components/ui/chip-group';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { TextField } from '@/components/ui/text-field';
import { type CorrectionStatus, fetchMyCorrections, fetchMySites, requestCorrection } from '@/lib/api';
import { addDays, formatDay, formatTime, parseCalendarDate, toIsoDate } from '@/lib/format';
import { PUNCH_ACTION_LABELS, PUNCH_LABELS, type PunchType } from '@/lib/punches/types';
import { useAsyncData } from '@/lib/use-async-data';
import { validateTimeOfDay } from '@/lib/validation';
import { spacing, typography } from '@/theme/tokens';

const PUNCH_TYPES: PunchType[] = ['in', 'out', 'break_start', 'break_end'];

/** How many days back a missed punch can be asked for from this screen. */
const DAYS_OFFERED = 7;

export const CORRECTION_BADGES: Record<CorrectionStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Waiting for decision', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Not approved', tone: 'danger' },
};

/**
 * Everyone's screen for a missed punch: say which punch, where and when,
 * and why. Nothing changes in the person's attendance until an admin or
 * manager approves the request.
 */
export default function CorrectionsScreen() {
  const sites = useAsyncData(fetchMySites);
  const { data: requests, error, isLoading, reload } = useAsyncData(fetchMyCorrections);

  const [today] = useState(() => toIsoDate(new Date()));
  const [type, setType] = useState<PunchType>('out');
  const [pickedSiteId, setPickedSiteId] = useState<string | null>(null);
  const [day, setDay] = useState(today);
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [timeError, setTimeError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Someone with one site does not have to choose it.
  const siteId = pickedSiteId ?? (sites.data?.length === 1 ? sites.data[0].id : null);

  async function handleSubmit() {
    const newTimeError = validateTimeOfDay(time);
    const newReasonError = reason.trim().length === 0 ? 'Say briefly what happened.' : null;
    setTimeError(newTimeError);
    setReasonError(newReasonError);
    setFormError(null);
    if (newTimeError || newReasonError) {
      return;
    }
    if (!siteId) {
      setFormError('Choose the site you were at.');
      return;
    }

    const punchedAt = toMoment(day, time);
    if (punchedAt.getTime() > Date.now()) {
      setTimeError('That time has not happened yet.');
      return;
    }

    setIsSubmitting(true);
    try {
      await requestCorrection({ site_id: siteId, type, punched_at: punchedAt.toISOString(), reason: reason.trim() });
      setTime('');
      setReason('');
      await reload();
    } catch (failure) {
      setFormError(failure instanceof Error ? failure.message : 'Could not send your request.');
    }
    setIsSubmitting(false);
  }

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="Missed a punch?" subtitle="Ask for it to be added. Your admin decides, and you can see the answer here." />

      <Card>
        <Text style={typography.heading}>New request</Text>
        <ErrorBanner message={formError} />

        <Text style={typography.label}>Which punch</Text>
        <ChipGroup
          options={PUNCH_TYPES.map((punchType) => ({ value: punchType, label: PUNCH_ACTION_LABELS[punchType] }))}
          selected={type}
          onSelect={setType}
        />

        {sites.data && sites.data.length > 1 && (
          <>
            <Text style={typography.label}>Where</Text>
            <ChipGroup
              options={sites.data.map((site) => ({ value: site.id, label: site.name }))}
              selected={siteId}
              onSelect={setPickedSiteId}
            />
          </>
        )}

        <Text style={typography.label}>Which day</Text>
        <ChipGroup options={daysBefore(today)} selected={day} onSelect={setDay} />

        <TextField
          label="At what time"
          value={time}
          onChangeText={setTime}
          error={timeError}
          placeholder="18:00"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
        />
        <TextField
          label="What happened"
          value={reason}
          onChangeText={setReason}
          error={reasonError}
          placeholder="Forgot to clock out"
          maxLength={300}
        />
        <Button label="Send request" onPress={handleSubmit} loading={isSubmitting} />
      </Card>

      <Text style={typography.heading}>Your requests</Text>
      <LoadState isLoading={isLoading} error={requests ? null : error} onRetry={reload} />

      {requests && requests.length === 0 && (
        <EmptyState icon="create-outline" title="No requests yet" message="Requests you send will appear here." />
      )}

      {requests?.map((request) => (
        <Card key={request.id}>
          <View style={styles.requestHeading}>
            <Text style={typography.body}>{PUNCH_LABELS[request.type]}</Text>
            <Badge label={CORRECTION_BADGES[request.status].label} tone={CORRECTION_BADGES[request.status].tone} />
          </View>
          <Text style={typography.caption}>
            {formatDay(request.punched_at)}, {formatTime(request.punched_at)} · {request.site_name}
          </Text>
          <Text style={typography.caption}>{request.reason}</Text>
        </Card>
      ))}
    </Screen>
  );
}

/** Today and the days before it, newest first, as choices for the day chips. */
function daysBefore(today: string): { value: string; label: string }[] {
  return Array.from({ length: DAYS_OFFERED }, (_unused, daysAgo) => {
    const date = addDays(today, -daysAgo);
    if (daysAgo === 0) return { value: date, label: 'Today' };
    if (daysAgo === 1) return { value: date, label: 'Yesterday' };
    return {
      value: date,
      label: parseCalendarDate(date).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }),
    };
  });
}

/** A day ("YYYY-MM-DD") and a clock time ("HH:MM") as one moment on the phone's own clock. */
function toMoment(day: string, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const date = parseCalendarDate(day);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
}

const styles = StyleSheet.create({
  requestHeading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
});
