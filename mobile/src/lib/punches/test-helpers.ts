/**
 * Builders used by the punch tests. Each returns a complete, valid object
 * so a test only has to state the one or two fields it cares about.
 */
import type { PendingPunch, PunchDraft, ServerPunch } from './types.ts';

export function punchDraft(overrides: Partial<PunchDraft> = {}): PunchDraft {
  return {
    clientEventId: 'event-1',
    siteId: 'site-1',
    type: 'in',
    deviceTime: '2026-01-05T09:00:00.000Z',
    latitude: 12.9716,
    longitude: 77.5946,
    accuracyM: 8,
    isMock: false,
    selfieFileName: null,
    ...overrides,
  };
}

export function pendingPunch(overrides: Partial<PendingPunch> = {}): PendingPunch {
  return {
    ...punchDraft(),
    attempts: 0,
    lastError: null,
    lastAttemptAt: null,
    refusedReason: null,
    ...overrides,
  };
}

export function serverPunch(overrides: Partial<ServerPunch> = {}): ServerPunch {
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
