import { Ionicons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { fetchMonthlyReport, type MonthlyReportRow, refreshMonthlyReport } from '@/lib/api';
import { shareMonthlyReport } from '@/lib/export-report';
import { addMonths, formatMinutes, formatMonth, toMonthKey } from '@/lib/format';
import { useAsyncData } from '@/lib/use-async-data';
import { colors, MIN_TOUCH_SIZE, spacing, typography } from '@/theme/tokens';

/**
 * Admin and manager screen: the monthly attendance report (Exercise 7).
 * The figures come from the attendance_days summary table, which a
 * background job fills in every hour.
 */
export default function ReportsScreen() {
  const [month, setMonth] = useState(() => toMonthKey(new Date()));
  const loadReport = useCallback(() => fetchMonthlyReport(month), [month]);
  const { data: rows, error, isLoading, reload } = useAsyncData(loadReport);
  const [busyAction, setBusyAction] = useState<'refresh' | 'export' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isCurrentMonth = month === toMonthKey(new Date());

  async function handleRefresh() {
    setBusyAction('refresh');
    setActionError(null);
    try {
      await refreshMonthlyReport(month);
      await reload();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Could not update the figures.');
    }
    setBusyAction(null);
  }

  async function handleExport() {
    if (!rows) {
      return;
    }
    setBusyAction('export');
    setActionError(null);
    try {
      await shareMonthlyReport(month, rows);
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Could not export the report.');
    }
    setBusyAction(null);
  }

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="Reports" />

      <View style={styles.monthPicker}>
        <MonthArrow icon="chevron-back" label="Previous month" onPress={() => setMonth(addMonths(month, -1))} />
        <Text style={typography.heading}>{formatMonth(month)}</Text>
        <MonthArrow
          icon="chevron-forward"
          label="Next month"
          onPress={() => setMonth(addMonths(month, 1))}
          disabled={isCurrentMonth}
        />
      </View>

      <ErrorBanner message={actionError} />
      <LoadState isLoading={isLoading} error={error} onRetry={reload} />

      {rows && !error && (
        <>
          {rows.map((row) => (
            <ReportCard key={row.membership_id} row={row} />
          ))}

          <Button label="Export CSV" onPress={handleExport} loading={busyAction === 'export'} disabled={busyAction !== null} />
          <Button
            label="Update figures now"
            variant="secondary"
            onPress={handleRefresh}
            loading={busyAction === 'refresh'}
            disabled={busyAction !== null}
          />
          <Text style={typography.caption}>
            Figures are updated automatically every hour for the day that has just finished. Today is
            included only after you tap Update figures now.
          </Text>
        </>
      )}
    </Screen>
  );
}

function ReportCard({ row }: { row: MonthlyReportRow }) {
  return (
    <Card>
      <Text style={typography.heading}>{row.full_name}</Text>
      <View style={styles.figures}>
        <Figure label="Present" value={row.present_days} />
        <Figure label="Late" value={row.late_days} />
        <Figure label="Half" value={row.half_days} />
        <Figure label="Absent" value={row.absent_days} />
        <Figure label="Leave" value={row.leave_days} />
      </View>
      <Text style={typography.caption}>
        {formatMinutes(row.worked_minutes)} worked · {formatMinutes(row.overtime_minutes)} overtime
      </Text>
    </Card>
  );
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.figure} accessibilityLabel={`${label} ${value} days`}>
      <Text style={styles.figureValue}>{value}</Text>
      <Text style={typography.caption}>{label}</Text>
    </View>
  );
}

type MonthArrowProps = {
  icon: 'chevron-back' | 'chevron-forward';
  label: string;
  onPress: () => void;
  disabled?: boolean;
};

function MonthArrow({ icon, label, onPress, disabled = false }: MonthArrowProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={styles.monthArrow}>
      <Ionicons name={icon} size={24} color={disabled ? colors.border : colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  monthPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthArrow: {
    width: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  figures: {
    flexDirection: 'row',
  },
  figure: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
  },
  figureValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
});
