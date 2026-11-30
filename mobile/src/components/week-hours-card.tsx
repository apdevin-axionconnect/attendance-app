import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/card';
import type { WeekDay } from '@/lib/api';
import { formatMinutes } from '@/lib/format';
import { colors, radius, spacing, typography } from '@/theme/tokens';

type WeekHoursCardProps = {
  /** The seven days of this week, Monday first, as the server summarised them. */
  days: WeekDay[];
  /** Today, written "YYYY-MM-DD", by the phone's own calendar. */
  todayDate: string;
  /** Minutes worked so far today, counted on the phone. The server has no figure for today yet. */
  todayMinutes: number;
};

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** A full bar stands for at least this long, so a short week does not look like a full one. */
const FULL_BAR_MINUTES = 8 * 60;
const CHART_HEIGHT = 72;
const SHORTEST_BAR = 4;

/**
 * This week's hours as one bar per day, with the total on top.
 *
 * If today is not one of the seven days, the list is last week's (the phone
 * was left open over the weekend, or is offline with an old copy). Showing
 * it would put today's hours on the wrong day, so nothing is shown until
 * the new week has been loaded.
 */
export function WeekHoursCard({ days, todayDate, todayMinutes }: WeekHoursCardProps) {
  if (!days.some((day) => day.work_date === todayDate)) {
    return null;
  }

  const minutesPerDay = days.map((day) => (day.work_date === todayDate ? todayMinutes : day.worked_minutes));
  const totalMinutes = minutesPerDay.reduce((sum, minutes) => sum + minutes, 0);
  const tallestMinutes = Math.max(FULL_BAR_MINUTES, ...minutesPerDay);

  return (
    <Card>
      <View>
        <Text style={typography.caption}>This week</Text>
        <Text style={typography.heading}>{formatMinutes(totalMinutes)}</Text>
      </View>

      <View style={styles.chart} accessible accessibilityLabel={`${formatMinutes(totalMinutes)} worked this week`}>
        {days.map((day, index) => {
          const isToday = day.work_date === todayDate;
          const barHeight = Math.max(SHORTEST_BAR, (minutesPerDay[index] / tallestMinutes) * CHART_HEIGHT);
          return (
            <View key={day.work_date} style={styles.day}>
              <View style={styles.barSpace}>
                <View style={[styles.bar, isToday && styles.barToday, { height: barHeight }]} />
              </View>
              <Text style={[typography.caption, isToday && styles.letterToday]}>{DAY_LETTERS[index]}</Text>
            </View>
          );
        })}
      </View>

      <Text style={typography.caption}>Today counts up as you work. Earlier days are final once the day has closed.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  chart: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  day: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
  },
  barSpace: {
    height: CHART_HEIGHT,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  bar: {
    width: '100%',
    maxWidth: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.outline,
  },
  barToday: {
    backgroundColor: colors.primary,
  },
  letterToday: {
    color: colors.text,
  },
});
