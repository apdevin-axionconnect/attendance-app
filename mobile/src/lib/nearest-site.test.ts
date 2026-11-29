import type { Site } from './api';
import { findNearestSite } from './nearest-site';
import { canManageOrganisation } from './roles';
import { reconnectDelayMs } from './use-live-updates';

const SHOP: Site = { id: 'shop', name: 'Main shop', latitude: 12.9716, longitude: 77.5946, radius_m: 100 };
const DEPOT: Site = { id: 'depot', name: 'Depot', latitude: 13.0827, longitude: 77.5877, radius_m: 200 };

describe('findNearestSite', () => {
  test('returns null when the person has no sites', () => {
    expect(findNearestSite([], SHOP)).toBeNull();
  });

  test('picks the closer of two sites', () => {
    const standingAtTheDepot = { latitude: 13.0828, longitude: 77.5877 };

    expect(findNearestSite([SHOP, DEPOT], standingAtTheDepot)?.site.id).toBe('depot');
  });

  test('says inside when within the radius and outside when beyond it', () => {
    const fiftyMetresNorth = { latitude: 12.97205, longitude: 77.5946 };
    const oneKilometreNorth = { latitude: 12.9806, longitude: 77.5946 };

    expect(findNearestSite([SHOP], fiftyMetresNorth)?.isInside).toBe(true);
    expect(findNearestSite([SHOP], oneKilometreNorth)?.isInside).toBe(false);
  });
});

describe('roles', () => {
  test('admins and managers can manage; staff cannot', () => {
    expect(canManageOrganisation('admin')).toBe(true);
    expect(canManageOrganisation('manager')).toBe(true);
    expect(canManageOrganisation('staff')).toBe(false);
  });
});

describe('live update reconnection', () => {
  test('waits longer after each failure, up to 30 seconds', () => {
    expect(reconnectDelayMs(1)).toBe(3_000);
    expect(reconnectDelayMs(2)).toBe(6_000);
    expect(reconnectDelayMs(3)).toBe(12_000);
    expect(reconnectDelayMs(10)).toBe(30_000);
  });
});
