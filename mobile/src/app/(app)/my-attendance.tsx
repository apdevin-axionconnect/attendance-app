import { Ionicons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Card } from '@/components/ui/card';
import { weeksOf } from '@/components/ui/date-range-calendar';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { type DayStatus, fetchMyMonth, type MyDay } from '@/lib/api';
import { addMonths, formatMinutes, formatMonth, toMonthKey } from '@/lib/format';
import { useAsyncData } from '@/lib/use-async-data';
import { colors, fonts, MIN_TOUCH_SIZE, radius, spacing, typography } from '@/theme/tokens';

/** How each kind of day is named and coloured, in the order of the legend. */
const DAY_LOOKS: { status: DayStatus; label: string; background: string; text: string }[] = [
  { status: 'present', label: 'Present', background: colors.successSoft, text: colors.success },
  { status: 'late', label: 'Late', background: colors.warningSoft, text: colors.warning },
  { status: 'half_day', label: 'Half day', background: colors.surfaceMuted, text: colors.text },
  { status: 'absent', label: 'Absent', background: colors.dangerSoft, text: colors.danger },
  { status: 'leave', label: 'Leave', background: colors.primarySoft, text: colors.primary },
];

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * Everyone's own attendance for a month: a calendar coloured by how each
 * day went, the totals, and the hours worked. It reads the same daily
 * summary the manager's report uses, so the two always agree.
 */
export default function MyAttendanceScreen() {
  const [month, setMonth] = useState(() => toMonthKey(new Date()));
  const loadMonth = useCallback(() => fetchMyMonth(month), [month]);
  const { data: days, error, isLoading, reload } = useAsyncData(loadMonth);

  const isCurrentMonth = month === toMonthKey(new Date());
  const dayByDate = new Map((days ?? []).map((day) => [day.work_date, day]));
  const workedMinutes = (days ?? []).reduce((sum, day) => sum + day.worked_minutes, 0);

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="My attendance" subtitle="Days are added once they have closed. Today appears tomorrow." />

      <View style={styles.monthPicker}>
        <MonthArrow icon="chevron-back" label="Previous month" onPress={() => setMonth(addMonths(month, -1))} />
        <Text style={[typography.heading, styles.monthName]}>{formatMonth(month)}</Text>
        <MonthArrow
          icon="chevron-forward"
          label="Next month"
          onPress={() => setMonth(addMonths(month, 1))}
          disabled={isCurrentMonth}
        />
      </View>

      <LoadState isLoading={isLoading} error={error} onRetry={reload} />

      {days && !error && (
        <>
          <Card>
            <View style={styles.week} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {WEEKDAY_LETTERS.map((letter, index) => (
                <Text key={index} style={[typography.caption, styles.cell, styles.centred]}>
                  {letter}
                </Text>
              ))}
            </View>
            {weeksOf(month).map((week, weekIndex) => (
              <View key={weekIndex} style={styles.week}>
                {week.map((date, dayIndex) =>
                  date === null ? (
                    <View key={dayIndex} style={styles.cell} />
                  ) : (
                    <DayCell key={date} date={date} day={dayByDate.get(date)} />
                  ),
                )}
              </View>
            ))}
          </Card>

          <Card>
            <Text style={typography.caption}>Worked this month</Text>
            <Text style={typography.title}>{formatMinutes(workedMinutes)}</Text>
            <View style={styles.counts}>
              {DAY_LOOKS.map((look) => (
                <View key={look.status} style={[styles.count, { backgroundColor: look.background }]}>
                  <Text style={[styles.countNumber, { color: look.text }]}>{countOf(days, look.status)}</Text>
                  <Text style={[typography.caption, { color: look.text }]}>{look.label}</Text>
                </View>
              ))}
            </View>
          </Card>
        </>
      )}
    </Screen>
  );
}

function countOf(days: MyDay[], status: DayStatus): number {
  return days.filter((day) => day.status === status).length;
}

function DayCell({ date, day }: { date: string; day: MyDay | undefined }) {
  const dayOfMonth = Number(date.slice('YYYY-MM-'.length));
  const look = DAY_LOOKS.find((candidate) => candidate.status === day?.status);

  return (
    <View
      style={styles.cell}
      accessible
      accessibilityLabel={look && day ? `${date}: ${look.label}, ${formatMinutes(day.worked_minutes)} worked` : `${date}: no record`}>
      <View style={[styles.day, look && { backgroundColor: look.background }]}>
        <Text style={[styles.dayNumber, look && { color: look.text, fontFamily: fonts.semibold }]} maxFontSizeMultiplier={1.4}>
          {dayOfMonth}
        </Text>
      </View>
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

const DAY_SIZE = 36;

const styles = StyleSheet.create({
  monthPicker: {
    flexDirection: 'row',
    alignItems: 'center',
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
  week: {
    flexDirection: 'row',
  },
  cell: {
    flex: 1,
    alignItems: 'center',
  },
  centred: {
    textAlign: 'center',
  },
  day: {
    width: DAY_SIZE,
    height: DAY_SIZE,
    borderRadius: DAY_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumber: {
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  counts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  count: {
    flexGrow: 1,
    flexBasis: 88,
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.lg,
  },
  countNumber: {
    fontSize: 22,
    fontFamily: fonts.bold,
  },
});
