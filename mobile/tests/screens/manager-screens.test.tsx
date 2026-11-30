import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import FlaggedScreen from '@/app/(app)/flagged';
import ReportsScreen from '@/app/(app)/reports';
import LiveScreen from '@/app/(app)/(tabs)/live';
import {
  type BoardEntry,
  fetchBoard,
  fetchContractors,
  fetchFlaggedPunches,
  fetchMonthlyReport,
  fetchRangeReport,
  fetchSites,
  type FlaggedPunch,
  type ManagedSite,
  type MonthlyReportRow,
  refreshMonthlyReport,
  reviewPunch,
} from '@/lib/api';

jest.mock('@/lib/api', () => ({
  fetchBoard: jest.fn(),
  fetchContractors: jest.fn(),
  fetchFlaggedPunches: jest.fn(),
  fetchMonthlyReport: jest.fn(),
  fetchRangeReport: jest.fn(),
  fetchSites: jest.fn(),
  refreshMonthlyReport: jest.fn(),
  reviewPunch: jest.fn(),
}));
// The live connection needs a server; these tests only care about what is drawn.
jest.mock('@/lib/use-live-updates', () => ({ useLiveUpdates: () => true }));
jest.mock('@/lib/export-report', () => ({ shareMonthlyReport: jest.fn() }));
jest.mock('@/components/selfie-image', () => ({ SelfieImage: () => null }));

const FLAGGED: FlaggedPunch = {
  id: 'punch-1',
  type: 'in',
  flag_reason: 'outside geofence',
  punched_at: '2026-01-05T03:30:00Z',
  server_time: '2026-01-05T03:30:05Z',
  distance_m: 240,
  is_offline: false,
  face_score: null,
  has_selfie: false,
  full_name: 'Tara Verma',
  site_name: 'Main shop',
  radius_m: 100,
};

const BOARD: BoardEntry[] = [
  { membership_id: 'm1', full_name: 'Asha Rao', state: 'in', since: '2026-01-05T03:30:00Z' },
  { membership_id: 'm2', full_name: 'Sam Kumar', state: 'in', since: '2026-01-05T03:40:00Z' },
  { membership_id: 'm3', full_name: 'Bilal Khan', state: 'not_arrived', since: null },
];

const REPORT: MonthlyReportRow[] = [
  { membership_id: 'm1', full_name: 'Asha Rao', present_days: 19, late_days: 1, half_days: 0, absent_days: 0, leave_days: 1, worked_minutes: 9480, overtime_minutes: 120 },
  { membership_id: 'm2', full_name: 'Bilal Khan', present_days: 14, late_days: 3, half_days: 0, absent_days: 2, leave_days: 0, worked_minutes: 8040, overtime_minutes: 0 },
];

const SITES = [
  { id: 'site-1', name: 'Main shop' },
  { id: 'site-2', name: 'Warehouse' },
] as ManagedSite[];

/** Waits until the grey loading shapes have been replaced by the screen's content. */
async function untilLoaded() {
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(fetchFlaggedPunches).mockResolvedValue([FLAGGED]);
  jest.mocked(fetchBoard).mockResolvedValue(BOARD);
  jest.mocked(fetchMonthlyReport).mockResolvedValue(REPORT);
  jest.mocked(fetchRangeReport).mockResolvedValue([REPORT[0]]);
  jest.mocked(fetchSites).mockResolvedValue(SITES);
  jest.mocked(fetchContractors).mockResolvedValue([{ id: 'c1', name: 'BuildRight', headcount_limit: null, headcount: 1 }]);
  jest.mocked(reviewPunch).mockResolvedValue(undefined);
  jest.mocked(refreshMonthlyReport).mockResolvedValue(undefined);
});

describe('reviewing flagged punches', () => {
  test('Approve is saved at once', async () => {
    await render(<FlaggedScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(reviewPunch).toHaveBeenCalledWith('punch-1', 'accepted'));
  });

  test('Reject asks first, and "Keep for now" rejects nothing', async () => {
    await render(<FlaggedScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.getByText('Reject this punch from Tara Verma?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Keep for now' }));

    expect(reviewPunch).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeOnTheScreen();
  });

  test('confirming the sheet rejects that punch, once', async () => {
    await render(<FlaggedScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('button', { name: 'Reject' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Reject punch' }));

    await waitFor(() => expect(reviewPunch).toHaveBeenCalledTimes(1));
    expect(reviewPunch).toHaveBeenCalledWith('punch-1', 'rejected');
  });

  test('when a decision fails because someone else already decided, the list is reloaded and the stale punch goes', async () => {
    jest.mocked(reviewPunch).mockRejectedValue(new Error('This punch has already been reviewed.'));
    jest.mocked(fetchFlaggedPunches).mockResolvedValueOnce([FLAGGED]).mockResolvedValue([]);
    await render(<FlaggedScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('button', { name: 'Approve' }));

    expect(await screen.findByText('All clear')).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent('This punch has already been reviewed.');
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});

describe('the live board', () => {
  test('it opens on the people who are in, with a count on every tab', async () => {
    await render(<LiveScreen />);
    await untilLoaded();

    expect(screen.getByRole('radio', { name: 'In 2' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Not arrived 1' })).toBeOnTheScreen();
    expect(screen.getByText('Asha Rao')).toBeOnTheScreen();
    expect(screen.queryByText('Bilal Khan')).toBeNull();
  });

  test('choosing another tab lists only that group, and an empty group says so', async () => {
    await render(<LiveScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('radio', { name: 'Not arrived 1' }));
    expect(screen.getByText('Bilal Khan')).toBeOnTheScreen();
    expect(screen.queryByText('Asha Rao')).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: 'On break 0' }));
    expect(screen.getByText('Nobody is on break')).toBeOnTheScreen();
  });

  test('choosing a site asks the server for that site only; "All sites" asks for everyone again', async () => {
    await render(<LiveScreen />);
    await untilLoaded();
    expect(fetchBoard).toHaveBeenLastCalledWith(null);

    await fireEvent.press(await screen.findByRole('radio', { name: 'Warehouse' }));
    await waitFor(() => expect(fetchBoard).toHaveBeenLastCalledWith('site-2'));

    await fireEvent.press(screen.getByRole('radio', { name: 'All sites' }));
    await waitFor(() => expect(fetchBoard).toHaveBeenLastCalledWith(null));
  });

  test('an organisation with one site is not offered a site filter', async () => {
    jest.mocked(fetchSites).mockResolvedValue([SITES[0]]);
    await render(<LiveScreen />);
    await untilLoaded();

    expect(screen.queryByRole('radio', { name: 'All sites' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Main shop' })).toBeNull();
  });

  test('flagged punches waiting for review are announced with their number', async () => {
    await render(<LiveScreen />);
    await untilLoaded();

    expect(await screen.findByText('1 flagged punch needs review')).toBeOnTheScreen();
  });
});

describe('the monthly report', () => {
  test('team totals and each person’s counts are written out, not only drawn', async () => {
    await render(<ReportsScreen />);
    await untilLoaded();

    expect(screen.getByLabelText('4 Late days')).toBeOnTheScreen();
    expect(screen.getByLabelText('2 Absent days')).toBeOnTheScreen();
    expect(screen.getByText('19 present · 1 late · 1 leave')).toBeOnTheScreen();
    expect(screen.getByText('14 present · 3 late · 2 absent')).toBeOnTheScreen();
  });

  test('Week shows Monday to Sunday of this week, and the arrows move a week at a time', async () => {
    await render(<ReportsScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('radio', { name: 'Week' }));
    await waitFor(() => expect(fetchRangeReport).toHaveBeenCalledTimes(1));
    const [from, to] = jest.mocked(fetchRangeReport).mock.calls[0];

    expect(new Date(`${from}T00:00:00`).getDay()).toBe(1);
    expect(new Date(`${to}T00:00:00`).getDay()).toBe(0);
    expect(screen.getByRole('button', { name: 'Next week' })).toBeDisabled();
    // Updating figures is a monthly action, so it is not offered for a week.
    expect(screen.queryByRole('button', { name: 'Update figures now' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Previous week' }));
    await waitFor(() => expect(fetchRangeReport).toHaveBeenCalledTimes(2));
    expect(jest.mocked(fetchRangeReport).mock.calls[1][0] < from).toBe(true);
  });

  test('choosing a site narrows the report to that site', async () => {
    await render(<ReportsScreen />);
    await untilLoaded();

    await fireEvent.press(await screen.findByRole('radio', { name: 'Warehouse' }));

    await waitFor(() =>
      expect(jest.mocked(fetchMonthlyReport).mock.lastCall?.[1]).toEqual({ siteId: 'site-2', contractorId: null }),
    );
  });

  test("choosing a contractor narrows the report to that contractor's people, and each line names its contractor", async () => {
    jest.mocked(fetchMonthlyReport).mockResolvedValue([{ ...REPORT[0], contractor_name: 'BuildRight' }]);
    await render(<ReportsScreen />);
    await untilLoaded();

    await fireEvent.press(await screen.findByRole('radio', { name: 'BuildRight' }));

    await waitFor(() =>
      expect(jest.mocked(fetchMonthlyReport).mock.lastCall?.[1]).toEqual({ siteId: null, contractorId: 'c1' }),
    );
    expect(screen.getByText('From BuildRight')).toBeOnTheScreen();
  });

  test('the month cannot be changed while its figures are being updated', async () => {
    // The update is held open until the test lets it finish.
    let finishUpdate = () => {};
    jest.mocked(refreshMonthlyReport).mockReturnValue(new Promise<void>((resolve) => (finishUpdate = resolve)));
    await render(<ReportsScreen />);
    await untilLoaded();

    const pressing = fireEvent.press(screen.getByRole('button', { name: 'Update figures now' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Update figures now' })).toBeBusy();

    finishUpdate();
    await pressing;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Previous month' })).toBeEnabled());
  });
});
