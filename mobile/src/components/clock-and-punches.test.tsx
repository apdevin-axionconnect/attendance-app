import { fireEvent, render, screen } from '@testing-library/react-native';

import type { LiveLocation } from '@/lib/use-live-location';

import { ClockCard } from './clock-card';
import { LocationProblem } from './location-problem';
import { PunchList } from './punch-list';
import { SiteStatusCard } from './site-status-card';

const MAIN_SHOP = { id: 'shop', name: 'Main shop', latitude: 12.9716, longitude: 77.5946, radius_m: 100 };

/** A slide control cannot be tapped. Tests confirm it the way a screen reader does. */
function confirmSlide(control: Parameters<typeof fireEvent.press>[0]) {
  return fireEvent(control, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
}

describe('ClockCard', () => {
  function renderCard(overrides: Partial<React.ComponentProps<typeof ClockCard>> = {}) {
    const onPunch = jest.fn();
    return {
      onPunch,
      rendered: render(
        <ClockCard workState="out" canPunch isOutsideSite={false} savingPunch={null} onPunch={onPunch} {...overrides} />,
      ),
    };
  }

  test('when clocked out, the only action offered is Clock in', async () => {
    const { rendered, onPunch } = renderCard({ workState: 'out' });
    await rendered;

    await confirmSlide(screen.getByRole('button', { name: 'Clock in' }));

    expect(screen.getByText('Clocked out')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Clock out' })).toBeNull();
    expect(onPunch).toHaveBeenCalledWith('in');
  });

  test('when clocked in, Start break and Clock out are offered, and Clock in is not', async () => {
    await renderCard({ workState: 'in' }).rendered;

    expect(screen.getByRole('button', { name: 'Start break' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Clock out' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Clock in' })).toBeNull();
  });

  test('on a break, the only action offered is End break', async () => {
    await renderCard({ workState: 'on_break' }).rendered;

    expect(screen.getByRole('button', { name: 'End break' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Clock out' })).toBeNull();
  });

  test('the buttons are disabled until the position and today\'s punches are known', async () => {
    const { rendered, onPunch } = renderCard({ canPunch: false });
    await rendered;

    await confirmSlide(screen.getByRole('button', { name: 'Clock in' }));

    expect(screen.getByRole('button', { name: 'Clock in' })).toBeDisabled();
    expect(onPunch).not.toHaveBeenCalled();
  });

  test('outside the site, the person is warned but can still continue', async () => {
    await renderCard({ isOutsideSite: true }).rendered;

    expect(screen.getByText('outside your site', { exact: false })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Clock in' })).toBeEnabled();
  });

  test('while one punch is being saved, every button is disabled', async () => {
    await renderCard({ workState: 'in', savingPunch: 'break_start' }).rendered;

    expect(screen.getByRole('button', { name: 'Start break' })).toBeBusy();
    expect(screen.getByRole('button', { name: 'Clock out' })).toBeDisabled();
  });
});

describe('PunchList', () => {
  test('shows each punch with its status', async () => {
    await render(
      <PunchList
        punches={[
          { clientEventId: '1', type: 'in', time: '2026-01-05T03:30:00Z', status: 'accepted', flagReason: null, syncError: null },
          { clientEventId: '2', type: 'break_start', time: '2026-01-05T07:30:00Z', status: 'pending', flagReason: null, syncError: null },
        ]}
      />,
    );

    expect(screen.getByText('Clocked in')).toBeOnTheScreen();
    expect(screen.getByText('Accepted')).toBeOnTheScreen();
    expect(screen.getByText('Break started')).toBeOnTheScreen();
    expect(screen.getByText('Waiting to sync')).toBeOnTheScreen();
  });

  test('a flagged punch shows the reason', async () => {
    await render(
      <PunchList
        punches={[
          { clientEventId: '1', type: 'in', time: '2026-01-05T03:30:00Z', status: 'flagged', flagReason: 'outside geofence', syncError: null },
        ]}
      />,
    );

    expect(screen.getByText('Flagged')).toBeOnTheScreen();
    expect(screen.getByText('Outside geofence')).toBeOnTheScreen();
  });

  test('a punch the server refused says so, with the reason', async () => {
    await render(
      <PunchList
        punches={[
          { clientEventId: '1', type: 'in', time: '2026-01-05T03:30:00Z', status: 'refused', flagReason: null, syncError: 'You are not assigned to this site.' },
        ]}
      />,
    );

    expect(screen.getByText('Not accepted')).toBeOnTheScreen();
    expect(screen.getByText('You are not assigned to this site.')).toBeOnTheScreen();
  });
});

describe('SiteStatusCard', () => {
  test('inside the geofence: shows the site, the distance and an Inside badge', async () => {
    await render(<SiteStatusCard nearest={{ site: MAIN_SHOP, distanceM: 42, isInside: true }} accuracyM={8} />);

    expect(screen.getByText('Main shop')).toBeOnTheScreen();
    expect(screen.getByText('42 m')).toBeOnTheScreen();
    expect(screen.getByText('Inside')).toBeOnTheScreen();
  });

  test('beyond the radius the badge says Outside', async () => {
    await render(<SiteStatusCard nearest={{ site: MAIN_SHOP, distanceM: 1240, isInside: false }} accuracyM={8} />);

    expect(screen.getByText('1.2 km')).toBeOnTheScreen();
    expect(screen.getByText('Outside')).toBeOnTheScreen();
  });

  test('poor GPS accuracy is pointed out', async () => {
    await render(<SiteStatusCard nearest={{ site: MAIN_SHOP, distanceM: 42, isInside: true }} accuracyM={120} />);

    expect(screen.getByText('Weak GPS signal', { exact: false })).toBeOnTheScreen();
  });

  test('before the first position arrives it says it is finding the location', async () => {
    await render(<SiteStatusCard nearest={null} accuracyM={null} />);

    expect(screen.getByText('Finding your location…')).toBeOnTheScreen();
  });
});

describe('LocationProblem', () => {
  async function renderProblem(location: LiveLocation) {
    const onRetry = jest.fn();
    await render(<LocationProblem location={location} onRetry={onRetry} />);
    return onRetry;
  }

  test('permission denied, and the phone can still ask: offers to allow it', async () => {
    const onRetry = await renderProblem({ status: 'permission-denied', canAskAgain: true });

    await fireEvent.press(screen.getByRole('button', { name: 'Allow location' }));

    expect(screen.getByText('Location access is off')).toBeOnTheScreen();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test('permission denied for good: points to the phone settings instead', async () => {
    await renderProblem({ status: 'permission-denied', canAskAgain: false });

    expect(screen.getByRole('button', { name: 'Open phone settings' })).toBeOnTheScreen();
  });

  test('GPS switched off: explains and offers to try again', async () => {
    const onRetry = await renderProblem({ status: 'gps-off' });

    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText('Location is switched off')).toBeOnTheScreen();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test('draws nothing when the position is fine', async () => {
    await renderProblem({ status: 'ready', latitude: 1, longitude: 2, accuracyM: 5, isMocked: false });

    expect(screen.queryByRole('button')).toBeNull();
  });
});
