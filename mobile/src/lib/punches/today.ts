import { stateAfterPunches, type WorkState } from './punch-state.ts';
import { toIsoDate } from '../format.ts';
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
 * Builds the Today list from what the server has and what is still on the
 * phone. A punch that is in both (synced a moment ago) is shown once, using
 * the server's version.
 *
 * Order: the server's punches first, in the order the server gave them,
 * then the phone's, in the order they were made. The two are not sorted
 * together by time, because they come from two different clocks. A phone
 * clock that is a few minutes off would shuffle the list and make the app
 * think, say, that a break ended before it began.
 */
export function mergeTodayPunches(serverPunches: ServerPunch[], queuedPunches: PendingPunch[]): PunchView[] {
  const fromServer: PunchView[] = serverPunches.map((punch) => ({
    clientEventId: punch.client_event_id,
    type: punch.type,
    time: punch.punched_at,
    status: punch.status,
    flagReason: punch.flag_reason,
    syncError: null,
  }));

  const syncedIds = serverPunches.map((punch) => punch.client_event_id);
  const fromPhone: PunchView[] = queuedPunches
    .filter((queued) => !syncedIds.includes(queued.clientEventId))
    .map((queued) => ({
      clientEventId: queued.clientEventId,
      type: queued.type,
      time: queued.deviceTime,
      status: queued.refusedReason ? 'refused' : 'pending',
      flagReason: null,
      syncError: queued.refusedReason ?? queued.lastError,
    }));

  return [...fromServer, ...fromPhone];
}

/**
 * Where the person stands now. Punches that will never count are left out:
 * those an admin rejected, and those the server refused to store.
 */
export function currentWorkState(today: PunchView[]): WorkState {
  const countedPunches = today.filter((punch) => punch.status !== 'rejected' && punch.status !== 'refused');
  return stateAfterPunches(countedPunches.map((punch) => punch.type));
}

/** How many punches are still waiting to be sent (refused ones are not waiting). */
export function countWaiting(queuedPunches: PendingPunch[]): number {
  return queuedPunches.filter((queued) => queued.refusedReason === null).length;
}

const MS_PER_MINUTE = 60_000;

/**
 * Minutes worked so far today, breaks left out. If the person is still
 * clocked in, the time up to `now` counts too.
 *
 * Only shifts that began on `todayDate` ("YYYY-MM-DD", the phone's own
 * calendar) are counted. The list can also hold last night's punches, for
 * someone still working across midnight. The server credits that whole
 * shift to the day it began, so counting it here would show it twice.
 *
 * It is an estimate for the Home screen only. Pay and reports use the
 * figure the server works out from the same punches.
 */
export function workedMinutesSoFar(today: PunchView[], now: Date, todayDate: string): number {
  const countedPunches = today.filter((punch) => punch.status !== 'rejected' && punch.status !== 'refused');
  let workedMs = 0;
  let workingSince: number | null = null;
  let shiftBeganToday = false;

  for (const punch of countedPunches) {
    const at = new Date(punch.time).getTime();
    if (punch.type === 'in') {
      shiftBeganToday = toIsoDate(new Date(punch.time)) === todayDate;
    }
    if (!shiftBeganToday) {
      continue;
    }
    const startsWork = punch.type === 'in' || punch.type === 'break_end';

    if (startsWork && workingSince === null) {
      workingSince = at;
    } else if (!startsWork && workingSince !== null) {
      workedMs += at - workingSince;
      workingSince = null;
    }
  }

  if (workingSince !== null) {
    workedMs += now.getTime() - workingSince;
  }
  return Math.max(0, Math.round(workedMs / MS_PER_MINUTE));
}
