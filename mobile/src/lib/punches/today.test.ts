import { isDueForRetry, retryDelayMs } from './backoff.ts';
import { pendingPunch, serverPunch } from './test-helpers.ts';
import { countWaiting, currentWorkState, mergeTodayPunches, wasMadeOffline, workedMinutesSoFar } from './today.ts';

describe('retry backoff', () => {
  test('the delay doubles after each failure and is capped at 10 minutes', () => {
    expect(retryDelayMs(0)).toBe(0);
    expect(retryDelayMs(1)).toBe(5_000);
    expect(retryDelayMs(2)).toBe(10_000);
    expect(retryDelayMs(3)).toBe(20_000);
    expect(retryDelayMs(30)).toBe(600_000);
  });

  test('a punch is retried only after its delay has passed', () => {
    const lastAttempt = '2026-01-05T09:00:00.000Z';

    expect(isDueForRetry(1, null, new Date(lastAttempt))).toBe(true);
    expect(isDueForRetry(2, lastAttempt, new Date('2026-01-05T09:00:09.000Z'))).toBe(false);
    expect(isDueForRetry(2, lastAttempt, new Date('2026-01-05T09:00:10.000Z'))).toBe(true);
  });
});

describe('wasMadeOffline', () => {
  const tappedAt = '2026-01-05T09:00:00.000Z';

  test('a punch sent within a minute of the tap is online', () => {
    expect(wasMadeOffline(pendingPunch({ deviceTime: tappedAt }), new Date('2026-01-05T09:00:02.000Z'))).toBe(false);
  });

  test('a punch that waited more than a minute is offline', () => {
    expect(wasMadeOffline(pendingPunch({ deviceTime: tappedAt }), new Date('2026-01-05T09:05:00.000Z'))).toBe(true);
  });

  test('a punch whose first attempt failed is offline, however quick the retry', () => {
    expect(wasMadeOffline(pendingPunch({ deviceTime: tappedAt, attempts: 1 }), new Date(tappedAt))).toBe(true);
  });
});

describe('mergeTodayPunches', () => {
  test('a punch that is both queued and on the server is listed once, as the server has it', () => {
    const today = mergeTodayPunches(
      [serverPunch({ client_event_id: 'event-1', status: 'flagged', flag_reason: 'outside geofence' })],
      [pendingPunch({ clientEventId: 'event-1' })],
    );

    expect(today).toHaveLength(1);
    expect(today[0]).toMatchObject({ status: 'flagged', flagReason: 'outside geofence' });
  });

  test('queued punches come after the server ones, in the order they were made', () => {
    const today = mergeTodayPunches(
      [serverPunch({ client_event_id: 'event-1' })],
      [
        pendingPunch({ clientEventId: 'event-2', type: 'break_start' }),
        pendingPunch({ clientEventId: 'event-3', type: 'break_end' }),
      ],
    );

    expect(today.map((punch) => punch.clientEventId)).toEqual(['event-1', 'event-2', 'event-3']);
    expect(today.map((punch) => punch.status)).toEqual(['accepted', 'pending', 'pending']);
  });

  test('a phone clock that is behind does not reorder the list', () => {
    // The server stored the clock-in at 09:00. The phone, 10 minutes slow,
    // stamped the break that followed as 08:55.
    const today = mergeTodayPunches(
      [serverPunch({ client_event_id: 'event-1', type: 'in', punched_at: '2026-01-05T09:00:00.000Z' })],
      [pendingPunch({ clientEventId: 'event-2', type: 'break_start', deviceTime: '2026-01-05T08:55:00.000Z' })],
    );

    expect(today.map((punch) => punch.type)).toEqual(['in', 'break_start']);
    expect(currentWorkState(today)).toBe('on_break');
  });

  test('a punch the server refused is shown as refused, with the reason', () => {
    const today = mergeTodayPunches([], [pendingPunch({ refusedReason: 'You are not assigned to this site.' })]);

    expect(today[0]).toMatchObject({ status: 'refused', syncError: 'You are not assigned to this site.' });
  });

  test('a queued punch shows why its last attempt failed', () => {
    const today = mergeTodayPunches([], [pendingPunch({ attempts: 2, lastError: "Can't reach the server." })]);

    expect(today[0]).toMatchObject({ status: 'pending', syncError: "Can't reach the server." });
  });
});

describe('currentWorkState', () => {
  test('a punch still on the phone counts: clocked in offline means clocked in', () => {
    expect(currentWorkState(mergeTodayPunches([], [pendingPunch({ type: 'in' })]))).toBe('in');
  });

  test('a punch an admin rejected does not count', () => {
    expect(currentWorkState(mergeTodayPunches([serverPunch({ status: 'rejected' })], []))).toBe('out');
  });

  test('a punch the server refused does not count, so the person is not stuck clocked in', () => {
    const today = mergeTodayPunches([], [pendingPunch({ type: 'in', refusedReason: 'Not assigned.' })]);

    expect(currentWorkState(today)).toBe('out');
  });

  test('a flagged punch still counts until an admin decides', () => {
    expect(currentWorkState(mergeTodayPunches([serverPunch({ status: 'flagged' })], []))).toBe('in');
  });
});

describe('countWaiting', () => {
  test('refused punches are not waiting to sync', () => {
    const queue = [pendingPunch(), pendingPunch({ clientEventId: 'event-2', refusedReason: 'No.' })];

    expect(countWaiting(queue)).toBe(1);
  });
});

/** A moment on the test computer's own clock, as the ISO text punches carry. */
function localTime(year: number, month: number, day: number, hour: number, minute: number): string {
  return new Date(year, month - 1, day, hour, minute).toISOString();
}

/** The calendar day, on the test computer's own clock, that an ISO time falls on. */
function dayOf(isoTime: string): string {
  const date = new Date(isoTime);
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

describe('workedMinutesSoFar', () => {
  const day = [
    serverPunch({ client_event_id: 'a', type: 'in', punched_at: '2026-01-05T09:00:00.000Z' }),
    serverPunch({ client_event_id: 'b', type: 'break_start', punched_at: '2026-01-05T13:00:00.000Z' }),
    serverPunch({ client_event_id: 'c', type: 'break_end', punched_at: '2026-01-05T13:30:00.000Z' }),
  ];

  test('breaks are left out and an open session counts up to now', () => {
    const today = mergeTodayPunches(day, []);

    expect(workedMinutesSoFar(today, new Date('2026-01-05T14:00:00.000Z'), dayOf('2026-01-05T09:00:00.000Z'))).toBe(270);
  });

  test('after clocking out the total stops growing', () => {
    const clockOut = serverPunch({ client_event_id: 'd', type: 'out', punched_at: '2026-01-05T15:30:00.000Z' });
    const today = mergeTodayPunches([...day, clockOut], []);

    expect(workedMinutesSoFar(today, new Date('2026-01-05T20:00:00.000Z'), dayOf('2026-01-05T09:00:00.000Z'))).toBe(360);
  });

  test('a rejected punch is ignored, and no punches means no minutes', () => {
    const rejected = mergeTodayPunches([serverPunch({ status: 'rejected' })], []);

    expect(workedMinutesSoFar(rejected, new Date('2026-01-05T14:00:00.000Z'), dayOf('2026-01-05T09:00:00.000Z'))).toBe(0);
    expect(workedMinutesSoFar([], new Date(), '2026-01-05')).toBe(0);
  });

  test("a shift that began yesterday is not counted again today: the server credits it to yesterday's bar", () => {
    // Clocked in last night and still working; the server sends these along as "carry-over" punches.
    const lastNight = localTime(2026, 1, 5, 22, 0);
    const lunchToday = localTime(2026, 1, 6, 13, 0);
    const overnight = mergeTodayPunches([serverPunch({ client_event_id: 'night', type: 'in', punched_at: lastNight })], []);

    expect(workedMinutesSoFar(overnight, new Date(lunchToday), '2026-01-06')).toBe(0);
  });

  test('after an overnight shift ends, a new clock-in today counts from that clock-in only', () => {
    const punches = mergeTodayPunches(
      [
        serverPunch({ client_event_id: 'n1', type: 'in', punched_at: localTime(2026, 1, 5, 22, 0) }),
        serverPunch({ client_event_id: 'n2', type: 'out', punched_at: localTime(2026, 1, 6, 6, 0) }),
        serverPunch({ client_event_id: 'd1', type: 'in', punched_at: localTime(2026, 1, 6, 21, 0) }),
      ],
      [],
    );

    expect(workedMinutesSoFar(punches, new Date(localTime(2026, 1, 6, 22, 30)), '2026-01-06')).toBe(90);
  });
});
