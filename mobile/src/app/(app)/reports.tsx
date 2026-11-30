import { Ionicons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { ContractorFilter, SiteFilter } from '@/components/site-filter';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChipGroup } from '@/components/ui/chip-group';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { fetchMonthlyReport, fetchRangeReport, type MonthlyReportRow, refreshMonthlyReport } from '@/lib/api';
import { shareMonthlyReport } from '@/lib/export-report';
import {
  addDays,
  addMonths,
  formatDateRange,
  formatMinutes,
  formatMonth,
  mondayOf,
  toIsoDate,
  toMonthKey,
} from '@/lib/format';
import { useAsyncData } from '@/lib/use-async-data';
import { colors, fonts, MIN_TOUCH_SIZE, radius, raised, spacing, typography } from '@/theme/tokens';

/**
 * Admin and manager screen: the monthly attendance report (Exercise 7).
 * The figures come from the attendance_days summary table, which a
 * background job fills in every hour.
 */
export default function ReportsScreen() {
  // The report covers either a calendar month or one week, Monday to Sunday.
  const [periodKind, setPeriodKind] = useState<PeriodKind>('month');
  const [month, setMonth] = useState(() => toMonthKey(new Date()));
  const [weekStart, setWeekStart] = useState(() => mondayOf(toIsoDate(new Date())));
  const [siteId, setSiteId] = useState<string | null>(null);
  const [contractorId, setContractorId] = useState<string | null>(null);
  const weekEnd = addDays(weekStart, DAYS_IN_WEEK - 1);

  const loadReport = useCallback(() => {
    const filter = { siteId, contractorId };
    return isMonthKind(periodKind)
      ? fetchMonthlyReport(month, filter)
      : fetchRangeReport(weekStart, weekEnd, filter);
  }, [periodKind, month, weekStart, weekEnd, siteId, contractorId]);
  const { data: rows, error, isLoading, reload } = useAsyncData(loadReport);
  const [busyAction, setBusyAction] = useState<'refresh' | 'export' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isMonth = periodKind === 'month';
  const isLatestPeriod = isMonth ? month === toMonthKey(new Date()) : weekStart === mondayOf(toIsoDate(new Date()));

  /** Moves one month or one week back (-1) or forward (+1). */
  function movePeriod(direction: number) {
    if (isMonth) {
      setMonth(addMonths(month, direction));
    } else {
      setWeekStart(addDays(weekStart, direction * DAYS_IN_WEEK));
    }
  }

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
      await shareMonthlyReport(isMonth ? month : `${weekStart}-to-${weekEnd}`, rows);
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Could not export the report.');
    }
    setBusyAction(null);
  }

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="Reports" />

      <ChipGroup options={PERIOD_KINDS} selected={periodKind} onSelect={setPeriodKind} />
      <SiteFilter selected={siteId} onSelect={setSiteId} />
      <ContractorFilter selected={contractorId} onSelect={setContractorId} />

      <View style={styles.monthPicker}>
        <MonthArrow
          icon="chevron-back"
          label={isMonth ? 'Previous month' : 'Previous week'}
          onPress={() => movePeriod(-1)}
          // The month cannot change while its figures are being updated or exported.
          disabled={busyAction !== null}
        />
        <Text style={[typography.heading, styles.monthName]}>
          {isMonth ? formatMonth(month) : formatDateRange(weekStart, weekEnd)}
        </Text>
        <MonthArrow
          icon="chevron-forward"
          label={isMonth ? 'Next month' : 'Next week'}
          onPress={() => movePeriod(1)}
          disabled={isLatestPeriod || busyAction !== null}
        />
      </View>

      <ErrorBanner message={actionError} />
      <LoadState isLoading={isLoading} error={error} onRetry={reload} />

      {rows && !error && (
        <>
          <View style={styles.totals}>
            <TotalTile label="Late days" value={sumOf(rows, 'late_days')} />
            <TotalTile label="Absent days" value={sumOf(rows, 'absent_days')} />
            <TotalTile label="Leave days" value={sumOf(rows, 'leave_days')} />
          </View>

          <View
            style={styles.legend}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            {DAY_KINDS.map((kind) => (
              <View key={kind.field} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: kind.color }]} />
                <Text style={typography.caption}>{kind.label}</Text>
              </View>
            ))}
          </View>

          {rows.map((row) => (
            <ReportCard key={row.membership_id} row={row} />
          ))}

          <Button
            label="Export CSV"
            onPress={handleExport}
            loading={busyAction === 'export'}
            disabled={busyAction !== null}
          />
          {isMonth && (
            <Button
              label="Update figures now"
              variant="secondary"
              onPress={handleRefresh}
              loading={busyAction === 'refresh'}
              disabled={busyAction !== null}
            />
          )}
          <Text style={typography.caption}>
            Figures are updated automatically every hour for the day that has just finished. Today is included only
            after you tap Update figures now.
          </Text>
        </>
      )}
    </Screen>
  );
}

type PeriodKind = 'month' | 'week';

const PERIOD_KINDS: { value: PeriodKind; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
];

const DAYS_IN_WEEK = 7;

function isMonthKind(kind: PeriodKind): boolean {
  return kind === 'month';
}

/** The five kinds of day, in the order they are drawn along each bar. */
const DAY_KINDS = [
  { field: 'present_days', label: 'Present', color: colors.success },
  { field: 'late_days', label: 'Late', color: colors.warning },
  { field: 'half_days', label: 'Half', color: colors.outline },
  { field: 'absent_days', label: 'Absent', color: colors.danger },
  { field: 'leave_days', label: 'Leave', color: colors.primary },
] as const;

type DayCountField = (typeof DAY_KINDS)[number]['field'];

function sumOf(rows: MonthlyReportRow[], field: DayCountField): number {
  return rows.reduce((sum, row) => sum + row[field], 0);
}

/**
 * One person's month as a single bar, split by kind of day, so a problem
 * (a lot of amber or red) stands out without reading any numbers. The
 * exact counts are written underneath.
 */
function ReportCard({ row }: { row: MonthlyReportRow }) {
  const countedKinds = DAY_KINDS.filter((kind) => row[kind.field] > 0);
  const summary = countedKinds.map((kind) => `${row[kind.field]} ${kind.label.toLowerCase()}`).join(' · ');

  return (
    <Card>
      <Text style={typography.heading}>{row.full_name}</Text>
      {row.contractor_name ? <Text style={typography.caption}>From {row.contractor_name}</Text> : null}

      <View style={styles.bar} accessible accessibilityLabel={summary || 'No days recorded'}>
        {countedKinds.map((kind) => (
          <View key={kind.field} style={{ flex: row[kind.field], backgroundColor: kind.color }} />
        ))}
      </View>

      <Text style={typography.body}>{summary || 'No days recorded yet'}</Text>
      <Text style={typography.caption}>
        {formatMinutes(row.worked_minutes)} worked · {formatMinutes(row.overtime_minutes)} overtime
      </Text>
    </Card>
  );
}

function TotalTile({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={styles.tileValue}>{value}</Text>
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
  monthName: {
    flex: 1,
    textAlign: 'center',
  },
  monthArrow: {
    width: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totals: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tile: {
    flexGrow: 1,
    flexBasis: 88,
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    ...raised,
  },
  tileValue: {
    fontSize: 24,
    fontFamily: fonts.bold,
    color: colors.text,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
  },
  bar: {
    flexDirection: 'row',
    // The gap lets the track show between segments, so two colours of similar brightness do not merge.
    gap: 2,
    height: 12,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
  },
});
