import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import MyAttendanceScreen from '@/app/(app)/my-attendance';
import { fetchMyMonth, type MyDay } from '@/lib/api';
import { toMonthKey } from '@/lib/format';

jest.mock('@/lib/api', () => ({ fetchMyMonth: jest.fn() }));

const THIS_MONTH = toMonthKey(new Date());

const DAYS: MyDay[] = [
  { work_date: `${THIS_MONTH}-02`, status: 'present', worked_minutes: 480 },
  { work_date: `${THIS_MONTH}-03`, status: 'present', worked_minutes: 450 },
  { work_date: `${THIS_MONTH}-04`, status: 'late', worked_minutes: 420 },
  { work_date: `${THIS_MONTH}-05`, status: 'absent', worked_minutes: 0 },
];

async function renderMonth(days: MyDay[] = DAYS) {
  jest.mocked(fetchMyMonth).mockResolvedValue(days);
  await render(<MyAttendanceScreen />);
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
}

beforeEach(() => jest.clearAllMocks());

describe('My attendance', () => {
  test('it asks for the current month and adds up the hours and the kinds of day', async () => {
    await renderMonth();

    expect(fetchMyMonth).toHaveBeenCalledWith(THIS_MONTH);
    // 8h + 7h 30m + 7h
    expect(screen.getByText('22h 30m')).toBeOnTheScreen();
    expect(screen.getByLabelText(`${THIS_MONTH}-04: Late, 7h 0m worked`)).toBeOnTheScreen();
    expect(screen.getByLabelText(`${THIS_MONTH}-06: no record`)).toBeOnTheScreen();
  });

  test('a month with nothing recorded shows zero hours, not an error', async () => {
    await renderMonth([]);

    expect(screen.getByText('0m')).toBeOnTheScreen();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('the previous month can be opened, but not a month in the future', async () => {
    await renderMonth();

    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Previous month' }));

    await waitFor(() => expect(fetchMyMonth).toHaveBeenCalledTimes(2));
    expect(jest.mocked(fetchMyMonth).mock.calls[1][0] < THIS_MONTH).toBe(true);
  });

  test('if the month cannot be loaded, the reason and a Try again button are shown', async () => {
    jest.mocked(fetchMyMonth).mockRejectedValue(new Error("Can't reach the server."));
    await render(<MyAttendanceScreen />);

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent("Can't reach the server.");
  });
});
