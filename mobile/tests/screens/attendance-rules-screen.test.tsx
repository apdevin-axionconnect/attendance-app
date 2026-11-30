import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import AttendanceRulesScreen from '@/app/(app)/attendance-rules';
import { type AttendanceRules, fetchAttendanceRules, saveAttendanceRules } from '@/lib/api';

jest.mock('@/lib/api', () => ({ fetchAttendanceRules: jest.fn(), saveAttendanceRules: jest.fn() }));

const DEFAULTS: AttendanceRules = { half_day_percent: 50, overtime_grace_minutes: 0, face_mismatch_action: 'flag' };

async function renderRules() {
  await render(<AttendanceRulesScreen />);
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(fetchAttendanceRules).mockResolvedValue(DEFAULTS);
  jest.mocked(saveAttendanceRules).mockImplementation(async (rules) => rules);
});

describe('attendance rules', () => {
  test('the form opens with the rules that are saved', async () => {
    await renderRules();

    expect(screen.getByLabelText('Share of the shift, in percent (10 to 90)')).toHaveDisplayValue('50');
    expect(screen.getByLabelText('Minutes allowed before overtime (0 to 120)')).toHaveDisplayValue('0');
    expect(screen.getByRole('radio', { name: 'Send to an admin to review' })).toBeChecked();
  });

  test('a number outside the allowed range, or not a whole number, is not sent', async () => {
    await renderRules();

    await fireEvent.changeText(screen.getByLabelText('Share of the shift, in percent (10 to 90)'), '95');
    await fireEvent.changeText(screen.getByLabelText('Minutes allowed before overtime (0 to 120)'), 'ten');
    await fireEvent.press(screen.getByRole('button', { name: 'Save rules' }));

    expect(screen.getByText('Enter a whole number from 10 to 90.')).toBeOnTheScreen();
    expect(screen.getByText('Enter a whole number from 0 to 120.')).toBeOnTheScreen();
    expect(saveAttendanceRules).not.toHaveBeenCalled();
  });

  test('changed rules are saved as numbers, with the chosen face-mismatch action', async () => {
    await renderRules();

    await fireEvent.changeText(screen.getByLabelText('Share of the shift, in percent (10 to 90)'), '75');
    await fireEvent.changeText(screen.getByLabelText('Minutes allowed before overtime (0 to 120)'), '15');
    await fireEvent.press(screen.getByRole('radio', { name: 'Turn the punch down at once' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save rules' }));

    await waitFor(() =>
      expect(saveAttendanceRules).toHaveBeenCalledWith({
        half_day_percent: 75,
        overtime_grace_minutes: 15,
        face_mismatch_action: 'reject',
      }),
    );
  });

  test('if saving fails, the reason is shown and nothing claims to be saved', async () => {
    jest.mocked(saveAttendanceRules).mockRejectedValue(new Error('Only an admin can change the attendance rules.'));
    await renderRules();

    await fireEvent.press(screen.getByRole('button', { name: 'Save rules' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Only an admin can change the attendance rules.'));
    expect(screen.queryByText('Saved.', { exact: false })).toBeNull();
  });
});
