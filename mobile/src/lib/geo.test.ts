// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { distanceInMetres, formatDistance, isInsideGeofence } from './geo.ts';

/**
 * Expected values come from the SQL function distance_m in db/schema.sql,
 * run on the Neon database for the same points. Exercise 3 requires the two
 * to agree within 1 metre.
 */
const SQL_REFERENCE = [
  { name: 'same point', from: [12.9716, 77.5946], to: [12.9716, 77.5946], sqlMetres: 0 },
  { name: 'about 100 m apart', from: [12.9716, 77.5946], to: [12.9725, 77.5946], sqlMetres: 100.0754 },
  { name: 'across a city', from: [12.9716, 77.5946], to: [13.0827, 77.5877], sqlMetres: 12376.3504 },
  { name: 'Bengaluru to Mumbai', from: [12.9716, 77.5946], to: [19.076, 72.8777], sqlMetres: 845318.3857 },
] as const;

test('distance matches the SQL distance_m function within 1 metre', () => {
  for (const sample of SQL_REFERENCE) {
    const metres = distanceInMetres(
      { latitude: sample.from[0], longitude: sample.from[1] },
      { latitude: sample.to[0], longitude: sample.to[1] },
    );
    const difference = Math.abs(metres - sample.sqlMetres);
    assert.ok(difference < 1, `${sample.name}: TypeScript ${metres} vs SQL ${sample.sqlMetres}`);
  }
});

test('the geofence edge counts as inside', () => {
  assert.equal(isInsideGeofence(100, 100), true);
  assert.equal(isInsideGeofence(100.1, 100), false);
});

test('distances are formatted for people', () => {
  assert.equal(formatDistance(84.6), '85 m');
  assert.equal(formatDistance(1240), '1.2 km');
});
