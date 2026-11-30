import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import CorrectionApprovalsScreen from '@/app/(app)/correction-approvals';
import CorrectionsScreen from '@/app/(app)/corrections';
import {
  type Correction,
  decideCorrection,
  fetchMyCorrections,
  fetchMySites,
  fetchPendingCorrections,
  type PendingCorrection,
  requestCorrection,
  type Site,
} from '@/lib/api';

jest.mock('@/lib/api', () => ({
  decideCorrection: jest.fn(),
  fetchMyCorrections: jest.fn(),
  fetchMySites: jest.fn(),
  fetchPendingCorrections: jest.fn(),
  requestCorrection: jest.fn(),
}));

const MAIN_SHOP: Site = { id: 'site-1', name: 'Main shop', latitude: 0, longitude: 0, radius_m: 100 };
const WAREHOUSE: Site = { id: 'site-2', name: 'Warehouse', latitude: 0, longitude: 0, radius_m: 100 };

const PENDING: PendingCorrection = {
  id: 'c1',
  type: 'out',
  punched_at: '2026-01-05T12:30:00Z',
  reason: 'Forgot to clock out',
  status: 'pending',
  created_at: '2026-01-05T13:00:00Z',
  site_name: 'Main shop',
  full_name: 'Sam Staff',
};

async function untilLoaded() {
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  jest.mocked(fetchMySites).mockResolvedValue([MAIN_SHOP]);
  jest.mocked(fetchMyCorrections).mockResolvedValue([]);
  jest.mocked(fetchPendingCorrections).mockResolvedValue([PENDING]);
  jest.mocked(requestCorrection).mockResolvedValue(undefined);
  jest.mocked(decideCorrection).mockResolvedValue(undefined);
});

describe('asking for a missed punch', () => {
  test('nothing is sent until the time and the reason are filled in properly', async () => {
    await render(<CorrectionsScreen />);
    await untilLoaded();

    await fireEvent.changeText(screen.getByLabelText('At what time'), '6pm');
    await fireEvent.press(screen.getByRole('button', { name: 'Send request' }));

    expect(screen.getByText('Say briefly what happened.')).toBeOnTheScreen();
    expect(requestCorrection).not.toHaveBeenCalled();
  });

  test('a complete request is sent with the chosen punch, the only site, and the day and time as one moment', async () => {
    jest.useFakeTimers({ now: new Date(2026, 0, 6, 9, 0) });
    await render(<CorrectionsScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('radio', { name: 'Yesterday' }));
    await fireEvent.changeText(screen.getByLabelText('At what time'), '18:05');
    await fireEvent.changeText(screen.getByLabelText('What happened'), ' Forgot to clock out ');
    await fireEvent.press(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() => expect(requestCorrection).toHaveBeenCalledTimes(1));
    expect(requestCorrection).toHaveBeenCalledWith({
      site_id: 'site-1',
      type: 'out',
      punched_at: new Date(2026, 0, 5, 18, 5).toISOString(),
      reason: 'Forgot to clock out',
    });
  });

  test('a time later today that has not happened yet is refused on the phone', async () => {
    jest.useFakeTimers({ now: new Date(2026, 0, 6, 9, 0) });
    await render(<CorrectionsScreen />);
    await untilLoaded();

    await fireEvent.changeText(screen.getByLabelText('At what time'), '18:05');
    await fireEvent.changeText(screen.getByLabelText('What happened'), 'Forgot');
    await fireEvent.press(screen.getByRole('button', { name: 'Send request' }));

    expect(screen.getByText('That time has not happened yet.')).toBeOnTheScreen();
    expect(requestCorrection).not.toHaveBeenCalled();
  });

  test('with more than one site the person must say where', async () => {
    jest.mocked(fetchMySites).mockResolvedValue([MAIN_SHOP, WAREHOUSE]);
    await render(<CorrectionsScreen />);
    await untilLoaded();

    await fireEvent.changeText(screen.getByLabelText('At what time'), '00:01');
    await fireEvent.changeText(screen.getByLabelText('What happened'), 'Forgot');
    await fireEvent.press(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose the site you were at.');

    await fireEvent.press(screen.getByRole('radio', { name: 'Warehouse' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(requestCorrection).toHaveBeenCalledWith(expect.objectContaining({ site_id: 'site-2' })));
  });

  test("earlier requests are listed with the admin's answer", async () => {
    const answered: Correction[] = [{ ...PENDING, status: 'approved' }];
    jest.mocked(fetchMyCorrections).mockResolvedValue(answered);
    await render(<CorrectionsScreen />);
    await untilLoaded();

    expect(screen.getByText('Approved')).toBeOnTheScreen();
    expect(screen.getByText('Forgot to clock out')).toBeOnTheScreen();
  });
});

describe('deciding correction requests', () => {
  test('the request shows who, what, and why, and Approve sends the decision', async () => {
    await render(<CorrectionApprovalsScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('button', { name: 'Approve' }));

    expect(screen.getByText('Sam Staff')).toBeOnTheScreen();
    expect(screen.getByText('Forgot to clock out')).toBeOnTheScreen();
    await waitFor(() => expect(decideCorrection).toHaveBeenCalledWith('c1', 'approved'));
  });

  test('if someone else already decided, the reason is shown and the stale request goes', async () => {
    jest.mocked(decideCorrection).mockRejectedValue(new Error('This request was not found or was already decided.'));
    jest.mocked(fetchPendingCorrections).mockResolvedValueOnce([PENDING]).mockResolvedValue([]);
    await render(<CorrectionApprovalsScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('button', { name: 'Reject' }));

    expect(await screen.findByText('Nothing to decide')).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent('This request was not found or was already decided.');
  });
});
