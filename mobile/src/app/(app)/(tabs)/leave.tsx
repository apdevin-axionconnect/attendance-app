import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatLeaveDates, LeaveStatusBadge } from '@/components/leave-status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DateRangeCalendar } from '@/components/ui/date-range-calendar';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { TextField } from '@/components/ui/text-field';
import { fetchMyLeave, requestLeave } from '@/lib/api';
import { toIsoDate } from '@/lib/format';
import { useAsyncData } from '@/lib/use-async-data';
import { useNow } from '@/lib/use-now';
import { spacing, typography } from '@/theme/tokens';

const TODAY_REFRESH_MS = 60_000;

/** Everyone's tab for time off: ask for leave and see how past requests went. */
export default function LeaveScreen() {
  const { data: requests, error, isLoading, reload } = useAsyncData(fetchMyLeave);
  // Both written "YYYY-MM-DD", the form the calendar and the API use.
  // This tab stays open for days, so "today" is re-read every minute rather than once.
  const today = toIsoDate(useNow(TODAY_REFRESH_MS));
  const [pickedStartDate, setStartDate] = useState(today);
  const [pickedEndDate, setEndDate] = useState(today);
  // A range picked before midnight can have slipped into the past by the time it is sent.
  const startDate = pickedStartDate < today ? today : pickedStartDate;
  const endDate = pickedEndDate < startDate ? startDate : pickedEndDate;
  // Counts sent requests. The calendar is rebuilt after each one, so the next tap starts a new range.
  const [sentCount, setSentCount] = useState(0);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Opening the tab again (for example by tapping a "Leave approved"
  // notification) shows the latest decision.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  function handleRangeChange(newStartDate: string, newEndDate: string) {
    setStartDate(newStartDate);
    setEndDate(newEndDate);
  }

  async function handleSubmit() {
    setFormError(null);
    setIsSubmitting(true);
    try {
      await requestLeave({
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      });
      setReason('');
      setSentCount(sentCount + 1);
      await reload();
    } catch (failure) {
      setFormError(failure instanceof Error ? failure.message : 'Could not send your request.');
    }
    setIsSubmitting(false);
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    await reload();
    setIsRefreshing(false);
  }

  return (
    <Screen hasTabBar isRefreshing={isRefreshing} onRefresh={handleRefresh}>
      <View style={styles.header}>
        <ScreenTitle title="Leave" subtitle="Ask for time off. Your admin is notified straight away." />
      </View>

      <Card>
        <Text style={typography.heading}>New request</Text>
        <ErrorBanner message={formError} />
        <DateRangeCalendar key={sentCount} startDate={startDate} endDate={endDate} onChange={handleRangeChange} minimumDate={today} />
        <Text style={typography.label}>{formatLeaveDates(startDate, endDate)}</Text>
        <TextField
          label="Reason (optional)"
          value={reason}
          onChangeText={setReason}
          placeholder="Family event"
          maxLength={300}
        />
        <Button label="Request leave" onPress={handleSubmit} loading={isSubmitting} />
      </Card>

      <Text style={typography.heading}>Your requests</Text>
      <LoadState isLoading={isLoading} error={requests ? null : error} onRetry={reload} />

      {requests && requests.length === 0 && (
        <EmptyState icon="calendar-outline" title="No requests yet" message="Requests you send will appear here." />
      )}

      {requests?.map((request) => (
        <Card key={request.id}>
          <Text style={typography.body}>{formatLeaveDates(request.start_date, request.end_date)}</Text>
          {request.reason ? <Text style={typography.caption}>{request.reason}</Text> : null}
          <LeaveStatusBadge status={request.status} />
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginTop: spacing.lg,
  },
});
