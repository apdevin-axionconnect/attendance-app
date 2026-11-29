import { distanceInMetres, formatDistance, isInsideGeofence } from './geo.ts';

/**
 * Expected values come from the SQL function distance_m in db/schema.sql,
 * run on the Neon database for the same points. Exercise 3 requires the two
 * to agree within 1 metre.
 */
const SQL_REFERENCE = [
  { name: 'the same point', from: [12.9716, 77.5946], to: [12.9716, 77.5946], sqlMetres: 0 },
  { name: 'about 100 m apart', from: [12.9716, 77.5946], to: [12.9725, 77.5946], sqlMetres: 100.0754 },
  { name: 'across a city', from: [12.9716, 77.5946], to: [13.0827, 77.5877], sqlMetres: 12376.3504 },
  { name: 'Bengaluru to Mumbai', from: [12.9716, 77.5946], to: [19.076, 72.8777], sqlMetres: 845318.3857 },
];

describe('distance', () => {
  test.each(SQL_REFERENCE)('$name: matches the SQL distance_m function within 1 metre', (sample) => {
    const metres = distanceInMetres(
      { latitude: sample.from[0], longitude: sample.from[1] },
      { latitude: sample.to[0], longitude: sample.to[1] },
    );

    expect(Math.abs(metres - sample.sqlMetres)).toBeLessThan(1);
  });

  test('the distance is the same in both directions', () => {
    const shop = { latitude: 12.9716, longitude: 77.5946 };
    const depot = { latitude: 13.0827, longitude: 77.5877 };

    expect(distanceInMetres(shop, depot)).toBeCloseTo(distanceInMetres(depot, shop));
  });
});

describe('the geofence', () => {
  test('the edge counts as inside', () => {
    expect(isInsideGeofence(100, 100)).toBe(true);
    expect(isInsideGeofence(100.1, 100)).toBe(false);
  });
});

describe('formatDistance', () => {
  test('uses metres below a kilometre and kilometres above', () => {
    expect(formatDistance(84.6)).toBe('85 m');
    expect(formatDistance(999)).toBe('999 m');
    expect(formatDistance(1240)).toBe('1.2 km');
  });
});
