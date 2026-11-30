import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import LeaveScreen from '@/app/(app)/(tabs)/leave';
import { fetchMyLeave, requestLeave } from '@/lib/api';
import { toIsoDate } from '@/lib/format';

jest.mock('@/lib/api', () => ({ fetchMyLeave: jest.fn(), requestLeave: jest.fn() }));

/** A day `daysFromNow` days after the real today, written "YYYY-MM-DD". */
function dayFromNow(daysFromNow: number): string {
  const now = new Date();
  return toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromNow));
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  jest.mocked(fetchMyLeave).mockResolvedValue([]);
  jest.mocked(requestLeave).mockResolvedValue(undefined);
});

describe('asking for leave', () => {
  test('with nothing picked, the request is for today', async () => {
    await render(<LeaveScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Request leave' }));

    await waitFor(() => expect(requestLeave).toHaveBeenCalledTimes(1));
    expect(requestLeave).toHaveBeenCalledWith({ start_date: dayFromNow(0), end_date: dayFromNow(0), reason: '' });
  });

  test('a day before today cannot be tapped', async () => {
    await render(<LeaveScreen />);

    // Yesterday is only on screen when it falls in the month shown.
    const yesterday = screen.queryByRole('button', { name: dayFromNow(-1) });
    if (yesterday) {
      expect(yesterday).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: dayFromNow(0) })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  });

  test('a tab left open past midnight never sends yesterday: the range moves up to the new today', async () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 18, 23, 58) });
    await render(<LeaveScreen />);

    // Three minutes later it is the 19th. The screen re-reads the date every minute.
    await jest.advanceTimersByTimeAsync(3 * 60_000);
    await fireEvent.press(screen.getByRole('button', { name: 'Request leave' }));

    await waitFor(() => expect(requestLeave).toHaveBeenCalledTimes(1));
    expect(requestLeave).toHaveBeenCalledWith({ start_date: '2026-11-19', end_date: '2026-11-19', reason: '' });
  });

  test('after a request is sent, the next tap starts a new range instead of extending the old one', async () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 10, 9, 0) });
    await render(<LeaveScreen />);

    await fireEvent.press(screen.getByRole('button', { name: '2026-11-12' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Request leave' }));
    await waitFor(() => expect(requestLeave).toHaveBeenCalledTimes(1));

    await fireEvent.press(screen.getByRole('button', { name: '2026-11-20' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Request leave' }));

    await waitFor(() => expect(requestLeave).toHaveBeenCalledTimes(2));
    expect(requestLeave).toHaveBeenLastCalledWith({ start_date: '2026-11-20', end_date: '2026-11-20', reason: '' });
  });
});
