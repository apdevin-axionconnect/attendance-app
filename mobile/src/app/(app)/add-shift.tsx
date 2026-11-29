import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/ui/button';
import { ErrorBanner } from '@/components/ui/error-banner';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { TextField } from '@/components/ui/text-field';
import { createShift } from '@/lib/api';
import { validateGraceMinutes, validateShiftName, validateTimeOfDay } from '@/lib/validation';
import { spacing, typography } from '@/theme/tokens';

/** Admin screen: create a shift from a name, start and end time, and grace period. */
export default function AddShiftScreen() {
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [graceText, setGraceText] = useState('10');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSave() {
    const newErrors = {
      name: validateShiftName(name),
      startTime: validateTimeOfDay(startTime),
      endTime: validateTimeOfDay(endTime),
      grace: validateGraceMinutes(graceText),
    };
    setErrors(newErrors);
    setFormError(null);
    if (Object.values(newErrors).some((error) => error !== null)) {
      return;
    }

    setIsSubmitting(true);
    try {
      await createShift({
        name: name.trim(),
        start_time: startTime.trim(),
        end_time: endTime.trim(),
        grace_minutes: Number(graceText.trim()),
      });
      router.back();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save the shift.');
      setIsSubmitting(false);
    }
  }

  return (
    <Screen>
      <BackButton />
      <ScreenTitle title="Add a shift" subtitle="Use the 24-hour clock, for example 09:00 and 17:30." />

      <View style={styles.form}>
        <ErrorBanner message={formError} />
        <TextField
          label="Shift name"
          value={name}
          onChangeText={setName}
          error={errors.name}
          placeholder="Day shift"
          autoCapitalize="words"
        />
        <View style={styles.times}>
          <View style={styles.time}>
            <TextField
              label="Starts"
              value={startTime}
              onChangeText={setStartTime}
              error={errors.startTime}
              placeholder="09:00"
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <View style={styles.time}>
            <TextField
              label="Ends"
              value={endTime}
              onChangeText={setEndTime}
              error={errors.endTime}
              placeholder="17:00"
              keyboardType="numbers-and-punctuation"
            />
          </View>
        </View>
        <Text style={typography.caption}>
          An end time earlier than the start, such as 22:00 to 06:00, is an overnight shift.
        </Text>
        <TextField
          label="Grace period in minutes"
          value={graceText}
          onChangeText={setGraceText}
          error={errors.grace}
          keyboardType="number-pad"
        />
        <Text style={typography.caption}>
          Someone who clocks in within this many minutes of the start is not marked late.
        </Text>
        <Button label="Save shift" onPress={handleSave} loading={isSubmitting} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.md,
  },
  times: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  time: {
    flex: 1,
  },
});
