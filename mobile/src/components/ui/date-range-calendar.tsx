import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { addMonths, formatMonth, toIsoDate } from '@/lib/format';
import { colors, fonts, MIN_TOUCH_SIZE, radius, spacing, typography } from '@/theme/tokens';

type DateRangeCalendarProps = {
  /** First and last day of the range, both written "YYYY-MM-DD". */
  startDate: string;
  endDate: string;
  onChange: (startDate: string, endDate: string) => void;
  /** The earliest day that can be picked, written "YYYY-MM-DD". */
  minimumDate: string;
};

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAYS_IN_WEEK = 7;

/**
 * A month view for choosing a range of days. The first tap picks the first
 * day, the second tap picks the last, and the days in between light up.
 * Tapping again starts a new range.
 *
 * Days are handled as "YYYY-MM-DD" text throughout. Written that way, two
 * days compare correctly as plain text, with no timezone to trip over.
 */
export function DateRangeCalendar({ startDate, endDate, onChange, minimumDate }: DateRangeCalendarProps) {
  const [month, setMonth] = useState(() => startDate.slice(0, 'YYYY-MM'.length));
  // True after the first tap, while the calendar waits for the last day.
  const [isChoosingEnd, setIsChoosingEnd] = useState(false);

  const isEarliestMonth = month <= minimumDate.slice(0, 'YYYY-MM'.length);

  function handleDayPress(day: string) {
    if (isChoosingEnd && day >= startDate) {
      onChange(startDate, day);
      setIsChoosingEnd(false);
    } else {
      onChange(day, day);
      setIsChoosingEnd(true);
    }
  }

  return (
    <View style={styles.calendar}>
      <View style={styles.header}>
        <MonthArrow
          icon="chevron-back"
          label="Previous month"
          onPress={() => setMonth(addMonths(month, -1))}
          disabled={isEarliestMonth}
        />
        <Text style={[typography.heading, styles.monthName]}>{formatMonth(month)}</Text>
        <MonthArrow icon="chevron-forward" label="Next month" onPress={() => setMonth(addMonths(month, 1))} />
      </View>

      <View style={styles.week} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {WEEKDAY_LETTERS.map((letter, index) => (
          <Text key={index} style={[typography.caption, styles.cell, styles.weekday]}>
            {letter}
          </Text>
        ))}
      </View>

      {weeksOf(month).map((week, weekIndex) => (
        <View key={weekIndex} style={styles.week}>
          {week.map((day, dayIndex) =>
            day === null ? (
              <View key={dayIndex} style={styles.cell} />
            ) : (
              <DayCell
                key={day}
                day={day}
                isEdge={day === startDate || day === endDate}
                isBetween={day > startDate && day < endDate}
                disabled={day < minimumDate}
                onPress={() => handleDayPress(day)}
              />
            ),
          )}
        </View>
      ))}

      <Text style={typography.caption}>
        {isChoosingEnd ? 'Now tap the last day, or leave it for a single day.' : 'Tap the first day, then the last.'}
      </Text>
    </View>
  );
}

type DayCellProps = {
  day: string;
  /** The first or last day of the range. */
  isEdge: boolean;
  isBetween: boolean;
  disabled: boolean;
  onPress: () => void;
};

function DayCell({ day, isEdge, isBetween, disabled, onPress }: DayCellProps) {
  const dayOfMonth = Number(day.slice('YYYY-MM-'.length));

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={day}
      accessibilityState={{ selected: isEdge || isBetween, disabled }}
      style={[styles.cell, styles.day, isBetween && styles.dayBetween, isEdge && styles.dayEdge]}>
      <Text
        style={[styles.dayNumber, disabled && styles.dayNumberDisabled, isEdge && styles.dayNumberEdge]}
        // A day cell cannot grow, so the number stops growing before it would be cut off.
        maxFontSizeMultiplier={1.4}>
        {dayOfMonth}
      </Text>
    </Pressable>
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
      style={styles.arrow}>
      <Ionicons name={icon} size={22} color={disabled ? colors.border : colors.primary} />
    </Pressable>
  );
}

/**
 * The days of a "YYYY-MM" month laid out in rows of seven, Monday first.
 * Places before the 1st and after the last day hold null.
 */
export function weeksOf(month: string): (string | null)[][] {
  const [year, monthNumber] = month.split('-').map(Number);
  const firstDay = new Date(year, monthNumber - 1, 1);
  const dayCount = new Date(year, monthNumber, 0).getDate();
  // getDay() counts from Sunday; the calendar starts on Monday.
  const blanksBefore = (firstDay.getDay() + DAYS_IN_WEEK - 1) % DAYS_IN_WEEK;

  const places: (string | null)[] = [];
  for (let blank = 0; blank < blanksBefore; blank += 1) {
    places.push(null);
  }
  for (let dayOfMonth = 1; dayOfMonth <= dayCount; dayOfMonth += 1) {
    places.push(toIsoDate(new Date(year, monthNumber - 1, dayOfMonth)));
  }
  while (places.length % DAYS_IN_WEEK !== 0) {
    places.push(null);
  }

  const weeks: (string | null)[][] = [];
  for (let start = 0; start < places.length; start += DAYS_IN_WEEK) {
    weeks.push(places.slice(start, start + DAYS_IN_WEEK));
  }
  return weeks;
}

const styles = StyleSheet.create({
  calendar: {
    gap: spacing.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthName: {
    flex: 1,
    textAlign: 'center',
  },
  arrow: {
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
  },
  weekday: {
    textAlign: 'center',
  },
  day: {
    height: MIN_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  dayBetween: {
    borderRadius: 0,
    backgroundColor: colors.primarySoft,
  },
  dayEdge: {
    backgroundColor: colors.primary,
  },
  dayNumber: {
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.text,
  },
  dayNumberDisabled: {
    color: colors.placeholder,
  },
  dayNumberEdge: {
    fontFamily: fonts.semibold,
    color: colors.onPrimary,
  },
});
