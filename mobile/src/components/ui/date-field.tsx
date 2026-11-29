import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, MIN_TOUCH_SIZE, radius, spacing, typography } from '@/theme/tokens';

type DateFieldProps = {
  label: string;
  value: Date;
  onChange: (date: Date) => void;
  /** The earliest date that can be picked. */
  minimumDate?: Date;
};

/**
 * A labelled field that opens the phone's own calendar to choose a date.
 * Android shows the calendar as a dialog; iOS shows it under the field.
 */
export function DateField({ label, value, onChange, minimumDate }: DateFieldProps) {
  const [isIosPickerOpen, setIsIosPickerOpen] = useState(false);

  function handlePress() {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        minimumDate,
        onChange: (_event, pickedDate) => {
          if (pickedDate) onChange(pickedDate);
        },
      });
    } else {
      setIsIosPickerOpen(!isIosPickerOpen);
    }
  }

  const formattedDate = value.toLocaleDateString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <View style={styles.container}>
      <Text style={typography.label}>{label}</Text>
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${formattedDate}. Tap to change.`}
        style={styles.field}>
        <Text style={typography.body}>{formattedDate}</Text>
      </Pressable>

      {Platform.OS === 'ios' && isIosPickerOpen && (
        <DateTimePicker
          value={value}
          mode="date"
          display="inline"
          minimumDate={minimumDate}
          onChange={(_event, pickedDate) => {
            if (pickedDate) onChange(pickedDate);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  field: {
    minHeight: MIN_TOUCH_SIZE + spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
});
