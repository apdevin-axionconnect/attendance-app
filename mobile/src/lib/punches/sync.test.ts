// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isDueForRetry, retryDelayMs } from './backoff.ts';
import { currentWorkState, mergeTodayPunches, wasMadeOffline } from './today.ts';
import type { PendingPunch, ServerPunch } from './types.ts';

function pendingPunch(overrides: Partial<PendingPunch>): PendingPunch {
  return {
    clientEventId: 'event-1',
    siteId: 'site-1',
    type: 'in',
    deviceTime: '2026-01-05T09:00:00.000Z',
    latitude: 0,
    longitude: 0,
    accuracyM: null,
    isMock: false,
    selfieUri: null,
    attempts: 0,
    lastError: null,
    lastAttemptAt: null,
    ...overrides,
  };
}

function serverPunch(overrides: Partial<ServerPunch>): ServerPunch {
  return {
    id: 'punch-1',
    client_event_id: 'event-1',
    type: 'in',
    status: 'accepted',
    flag_reason: null,
    punched_at: '2026-01-05T09:00:00.000Z',
    is_offline: false,
    distance_m: 5,
    has_selfie: true,
    ...overrides,
  };
}

test('the retry delay doubles and is capped at 10 minutes', () => {
  assert.equal(retryDelayMs(0), 0);
  assert.equal(retryDelayMs(1), 5_000);
  assert.equal(retryDelayMs(2), 10_000);
  assert.equal(retryDelayMs(3), 20_000);
  assert.equal(retryDelayMs(30), 600_000);
});

test('a punch is retried only after its delay has passed', () => {
  const lastAttempt = '2026-01-05T09:00:00.000Z';
  assert.equal(isDueForRetry(1, null, new Date(lastAttempt)), true);
  assert.equal(isDueForRetry(2, lastAttempt, new Date('2026-01-05T09:00:09.000Z')), false);
  assert.equal(isDueForRetry(2, lastAttempt, new Date('2026-01-05T09:00:10.000Z')), true);
});

test('a punch synced immediately is online; a delayed or retried one is offline', () => {
  const tappedAt = '2026-01-05T09:00:00.000Z';
  const fresh = pendingPunch({ deviceTime: tappedAt });
  assert.equal(wasMadeOffline(fresh, new Date('2026-01-05T09:00:02.000Z')), false);
  assert.equal(wasMadeOffline(fresh, new Date('2026-01-05T09:05:00.000Z')), true);
  assert.equal(wasMadeOffline(pendingPunch({ deviceTime: tappedAt, attempts: 1 }), new Date(tappedAt)), true);
});

test('a punch that is both queued and on the server is listed once', () => {
  const today = mergeTodayPunches(
    [serverPunch({ client_event_id: 'event-1' })],
    [pendingPunch({ clientEventId: 'event-1' }), pendingPunch({ clientEventId: 'event-2', type: 'out', deviceTime: '2026-01-05T17:00:00.000Z' })],
  );
  assert.equal(today.length, 2);
  assert.deepEqual(today.map((punch) => punch.status), ['accepted', 'pending']);
});

test('queued punches count towards the current state, rejected ones do not', () => {
  const clockedInOffline = mergeTodayPunches([], [pendingPunch({ type: 'in' })]);
  assert.equal(currentWorkState(clockedInOffline), 'in');

  const rejectedClockIn = mergeTodayPunches([serverPunch({ status: 'rejected' })], []);
  assert.equal(currentWorkState(rejectedClockIn), 'out');
});
