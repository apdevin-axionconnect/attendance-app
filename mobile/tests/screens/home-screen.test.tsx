import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import HomeScreen from '@/app/(app)/(tabs)/index';
import { fetchMyShift, fetchMySites, fetchMyWeek, type Membership, type Site } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { useCurrentMembership, useMembership } from '@/lib/membership-context';
import { usePunches } from '@/lib/punches/punches-context';
import type { PunchView } from '@/lib/punches/types';
import { type LiveLocation, useLiveLocation } from '@/lib/use-live-location';

jest.mock('@/lib/api', () => ({ fetchMySites: jest.fn(), fetchMyWeek: jest.fn(), fetchMyShift: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ tapSuccess: jest.fn(), tapError: jest.fn() }));
jest.mock('@/lib/membership-context', () => ({ useCurrentMembership: jest.fn(), useMembership: jest.fn() }));
jest.mock('@/lib/punches/punches-context', () => ({ usePunches: jest.fn() }));
jest.mock('@/lib/use-live-location', () => ({ useLiveLocation: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'new-event-id' }));

const MAIN_SHOP: Site = { id: 'shop', name: 'Main shop', latitude: 12.9716, longitude: 77.5946, radius_m: 100 };
const AT_THE_SHOP: LiveLocation = { status: 'ready', latitude: 12.9716, longitude: 77.5946, accuracyM: 8, isMocked: false };
const FAR_AWAY: LiveLocation = { ...AT_THE_SHOP, latitude: 12.9816 };

const CLOCK_IN: PunchView = {
  clientEventId: 'event-1',
  type: 'in',
  time: '2026-01-05T03:30:00Z',
  status: 'accepted',
  flagReason: null,
  syncError: null,
};

/** A slide control cannot be tapped. Tests confirm it the way a screen reader does. */
function confirmSlide(control: Parameters<typeof fireEvent.press>[0]) {
  return fireEvent(control, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
}

const mockRecordPunch = jest.fn();
const mockSyncNow = jest.fn();

type Situation = {
  role?: Membership['role'];
  sites?: Site[];
  location?: LiveLocation;
  today?: PunchView[];
  isLoaded?: boolean;
  pendingCount?: number;
};

/** Sets up everything Home reads, then draws it. */
async function renderHome(situation: Situation = {}) {
  const membership: Membership = {
    id: 'membership-1',
    org_id: 'org-1',
    org_name: 'Sunrise Bakery',
    role: situation.role ?? 'staff',
    invite_code: null,
  };
  jest.mocked(authClient.useSession).mockReturnValue({
    data: { user: { id: 'user-1', name: 'Asha Rao' } },
    isPending: false,
  } as never);
  jest.mocked(useCurrentMembership).mockReturnValue(membership);
  jest.mocked(useMembership).mockReturnValue({ membership, reloadMembership: jest.fn() });
  jest.mocked(fetchMySites).mockResolvedValue(situation.sites ?? [MAIN_SHOP]);
  jest.mocked(useLiveLocation).mockReturnValue({ location: situation.location ?? AT_THE_SHOP, retry: jest.fn() });
  jest.mocked(usePunches).mockReturnValue({
    today: situation.today ?? [],
    isLoaded: situation.isLoaded ?? true,
    pendingCount: situation.pendingCount ?? 0,
    isSyncing: false,
    recordPunch: mockRecordPunch,
    syncNow: mockSyncNow,
    refresh: jest.fn(),
  });

  await render(<HomeScreen />);
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRecordPunch.mockResolvedValue(undefined);
});

describe('Home for someone with no site', () => {
  test('a new admin is told to add their first site, with a button that goes there', async () => {
    await renderHome({ role: 'admin', sites: [] });

    await fireEvent.press(screen.getByRole('button', { name: 'Add a site' }));

    expect(screen.getByText('Set up your first site')).toBeOnTheScreen();
    expect(router.push).toHaveBeenCalledWith('/add-site');
  });

  test('staff are told to ask their admin, and are not offered admin actions', async () => {
    await renderHome({ role: 'staff', sites: [] });

    expect(screen.getByText('No site assigned yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add a site' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clock in' })).toBeNull();
  });
});

describe('Home with a site', () => {
  test('greets the person and shows their organisation, site and distance', async () => {
    await renderHome();

    expect(screen.getByText('Asha')).toBeOnTheScreen();
    expect(screen.getByText('Sunrise Bakery')).toBeOnTheScreen();
    expect(screen.getByText('Main shop')).toBeOnTheScreen();
    expect(screen.getByText('Inside')).toBeOnTheScreen();
  });

  test('away from the site the badge says Outside and a warning is shown', async () => {
    await renderHome({ location: FAR_AWAY });

    expect(screen.getByText('Outside')).toBeOnTheScreen();
    expect(screen.getByText('outside your site', { exact: false })).toBeOnTheScreen();
  });

  test("until today's punches are known, the clock button cannot be used", async () => {
    await renderHome({ isLoaded: false });

    expect(screen.getByRole('button', { name: 'Clock in' })).toBeDisabled();
  });

  test('with location permission denied it explains, instead of crashing or offering to clock in', async () => {
    await renderHome({ location: { status: 'permission-denied', canAskAgain: true } });

    expect(screen.getByText('Location access is off')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Clock in' })).toBeDisabled();
  });
});

describe('clocking from Home', () => {
  test('Clock in opens the selfie screen for the nearest site, and saves nothing yet', async () => {
    await renderHome();

    await confirmSlide(screen.getByRole('button', { name: 'Clock in' }));

    expect(router.push).toHaveBeenCalledWith({ pathname: '/capture', params: { type: 'in', siteId: 'shop' } });
    expect(mockRecordPunch).not.toHaveBeenCalled();
  });

  test('a quick double tap on Clock in opens the selfie screen only once', async () => {
    await renderHome();
    const clockIn = screen.getByRole('button', { name: 'Clock in' });

    await confirmSlide(clockIn);
    await confirmSlide(clockIn);

    expect(router.push).toHaveBeenCalledTimes(1);
  });

  test('someone clocked in is offered Start break and Clock out, not Clock in', async () => {
    await renderHome({ today: [CLOCK_IN] });

    expect(screen.getByRole('button', { name: 'Start break' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Clock out' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Clock in' })).toBeNull();
  });

  test('Start break is recorded at once, with the position and no selfie', async () => {
    await renderHome({ today: [CLOCK_IN] });

    await fireEvent.press(screen.getByRole('button', { name: 'Start break' }));

    await waitFor(() => expect(mockRecordPunch).toHaveBeenCalledTimes(1));
    expect(mockRecordPunch).toHaveBeenCalledWith(
      expect.objectContaining({
        clientEventId: 'new-event-id',
        siteId: 'shop',
        type: 'break_start',
        latitude: AT_THE_SHOP.status === 'ready' ? AT_THE_SHOP.latitude : 0,
        selfieFileName: null,
      }),
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  test('a fake-GPS position is reported honestly with the punch', async () => {
    await renderHome({ today: [CLOCK_IN], location: { ...AT_THE_SHOP, isMocked: true } as LiveLocation });

    await fireEvent.press(screen.getByRole('button', { name: 'Start break' }));

    await waitFor(() => expect(mockRecordPunch).toHaveBeenCalledWith(expect.objectContaining({ isMock: true })));
  });
});

describe('the shift line and the link to the month', () => {
  test("the person's shift is shown under their organisation", async () => {
    jest.mocked(fetchMyShift).mockResolvedValue({ name: 'Morning', start_time: '09:00', end_time: '17:00' });
    await renderHome();

    expect(await screen.findByText('Morning shift · 09:00 to 17:00')).toBeOnTheScreen();
  });

  test('someone on no shift sees no shift line, and the month button opens My attendance', async () => {
    jest.mocked(fetchMyShift).mockResolvedValue(null);
    await renderHome();

    await fireEvent.press(screen.getByRole('button', { name: 'See my month' }));

    expect(screen.queryByText('shift ·', { exact: false })).toBeNull();
    expect(router.push).toHaveBeenCalledWith('/my-attendance');
  });
});

describe('the weekly hours', () => {
  test('opening Home asks the server for the week once, not twice', async () => {
    await renderHome();

    expect(fetchMyWeek).toHaveBeenCalledTimes(1);
  });
});

describe('the Today list and the sync notice', () => {
  test("today's punches are listed with their status", async () => {
    await renderHome({ today: [CLOCK_IN] });

    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(screen.getByText('Accepted')).toBeOnTheScreen();
  });

  test('queued punches are counted, with a Sync now button', async () => {
    await renderHome({ today: [{ ...CLOCK_IN, status: 'pending' }], pendingCount: 1 });

    await fireEvent.press(screen.getByRole('button', { name: 'Sync now' }));

    expect(screen.getByText('1 punch waiting to sync')).toBeOnTheScreen();
    expect(screen.getByText('Waiting to sync')).toBeOnTheScreen();
    expect(mockSyncNow).toHaveBeenCalledTimes(1);
  });

  test('with nothing queued, the sync notice is not shown', async () => {
    await renderHome({ today: [CLOCK_IN] });

    expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
  });
});
