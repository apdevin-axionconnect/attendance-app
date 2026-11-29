import { stateAfterPunches, type WorkState } from './punch-state.ts';
import type { PendingPunch, PunchView, ServerPunch } from './types.ts';

/**
 * A punch counts as "made offline" when it did not reach the server straight
 * away: an earlier attempt failed, or it sat in the queue for over a minute
 * (for example because the app was closed).
 */
const ONLINE_WINDOW_MS = 60_000;

export function wasMadeOffline(pending: PendingPunch, now: Date): boolean {
  const ageMs = now.getTime() - new Date(pending.deviceTime).getTime();
  return pending.attempts > 0 || ageMs > ONLINE_WINDOW_MS;
}

/**
 * Builds the Today list from what the server has and what is still queued on
 * the phone. A punch that is in both (synced a moment ago) is shown once,
 * using the server's version.
 */
export function mergeTodayPunches(serverPunches: ServerPunch[], pendingPunches: PendingPunch[]): PunchView[] {
  const fromServer: PunchView[] = serverPunches.map((punch) => ({
    clientEventId: punch.client_event_id,
    type: punch.type,
    time: punch.punched_at,
    status: punch.status,
    flagReason: punch.flag_reason,
    syncError: null,
  }));

  const syncedIds = serverPunches.map((punch) => punch.client_event_id);
  const stillPending: PunchView[] = pendingPunches
    .filter((pending) => !syncedIds.includes(pending.clientEventId))
    .map((pending) => ({
      clientEventId: pending.clientEventId,
      type: pending.type,
      time: pending.deviceTime,
      status: 'pending',
      flagReason: null,
      syncError: pending.lastError,
    }));

  return [...fromServer, ...stillPending].sort((a, b) => a.time.localeCompare(b.time));
}

/** Where the person stands now. Punches an admin rejected do not count. */
export function currentWorkState(today: PunchView[]): WorkState {
  const countedPunches = today.filter((punch) => punch.status !== 'rejected');
  return stateAfterPunches(countedPunches.map((punch) => punch.type));
}
