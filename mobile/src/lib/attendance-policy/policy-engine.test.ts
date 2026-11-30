import { EXAMPLE_DAYS, type ExampleDay } from './example-days.ts';
import { measureDay } from './measure-day.ts';
import { summariseDay } from './policy-engine.ts';
import { AbsentRule, PresentRule } from './status-rules.ts';
import { createShift, type DayInput, toMinutes } from './types.ts';

const MINUTES_PER_DAY = 24 * 60;

/** Turns an example written with clock times into the engine's input. */
function toDayInput(example: ExampleDay): DayInput {
  return {
    punches: example.punches.map((punch) => ({
      type: punch.type,
      minute: toMinutes(punch.time) + (punch.nextDay ? MINUTES_PER_DAY : 0),
    })),
    shift: example.shift ? createShift(example.shift.start, example.shift.end, example.shift.graceMinutes) : null,
    isOnApprovedLeave: example.isOnApprovedLeave ?? false,
  };
}

/**
 * The same example days are also run through the SQL roll-up on the real
 * database (npm run test:policy in server/), so the two implementations of
 * the policy are proven to agree.
 */
describe('the attendance policy engine', () => {
  test.each(EXAMPLE_DAYS)('$name', (example) => {
    const summary = summariseDay(toDayInput(example));

    expect({
      status: summary.status,
      workedMinutes: summary.workedMinutes,
      overtimeMinutes: summary.overtimeMinutes,
    }).toEqual(example.expected);
  });

  test('the first clock-in and last clock-out of the day are reported', () => {
    const summary = summariseDay({
      punches: [
        { type: 'in', minute: toMinutes('09:00') },
        { type: 'out', minute: toMinutes('12:00') },
        { type: 'in', minute: toMinutes('13:00') },
        { type: 'out', minute: toMinutes('17:30') },
      ],
      shift: null,
      isOnApprovedLeave: false,
    });

    expect(summary.firstInMinute).toBe(toMinutes('09:00'));
    expect(summary.lastOutMinute).toBe(toMinutes('17:30'));
  });

  test('punches that make no sense in order are skipped, not counted', () => {
    const facts = measureDay({
      punches: [
        { type: 'out', minute: toMinutes('08:00') }, // clock-out before any clock-in
        { type: 'in', minute: toMinutes('09:00') },
        { type: 'in', minute: toMinutes('09:30') }, // second clock-in in a row
        { type: 'break_end', minute: toMinutes('10:00') }, // break end with no break
        { type: 'out', minute: toMinutes('11:00') },
      ],
      shift: null,
      isOnApprovedLeave: false,
    });

    expect(facts.workedMinutes).toBe(120);
  });

  test('clocking out during a break ends the break at the clock-out', () => {
    const facts = measureDay({
      punches: [
        { type: 'in', minute: toMinutes('09:00') },
        { type: 'break_start', minute: toMinutes('12:00') },
        { type: 'out', minute: toMinutes('13:00') },
      ],
      shift: null,
      isOnApprovedLeave: false,
    });

    expect(facts.workedMinutes).toBe(180);
  });

  test('approved leave does not override a day the person actually worked', () => {
    const summary = summariseDay({
      punches: [
        { type: 'in', minute: toMinutes('09:00') },
        { type: 'out', minute: toMinutes('17:00') },
      ],
      shift: createShift('09:00', '17:00', 10),
      isOnApprovedLeave: true,
    });

    expect(summary.status).toBe('present');
  });
});

describe('shifts', () => {
  test('an overnight shift ends after minute 1440', () => {
    expect(createShift('22:00', '06:00', 10)).toEqual({ startMinute: 1320, endMinute: 1800, graceMinutes: 10 });
  });

  test('a day shift ends on the same day', () => {
    expect(createShift('09:00', '17:00', 5)).toEqual({ startMinute: 540, endMinute: 1020, graceMinutes: 5 });
  });
});

describe('the strategy pattern', () => {
  test('the list of rules can be swapped without touching the engine', () => {
    // A company that does not track lateness or half days uses only two rules.
    const lenientRules = [new AbsentRule(), new PresentRule()];
    const lateDay = toDayInput(EXAMPLE_DAYS.find((example) => example.name === 'late beyond grace') as ExampleDay);

    expect(summariseDay(lateDay).status).toBe('late');
    expect(summariseDay(lateDay, lenientRules).status).toBe('present');
  });
});

describe("an organisation's own rules", () => {
  // An 8-hour shift, 09:00 to 17:00, with 5 hours 30 minutes worked.
  const shortDay: DayInput = {
    punches: [
      { type: 'in', minute: toMinutes('09:00') },
      { type: 'out', minute: toMinutes('14:30') },
    ],
    shift: createShift('09:00', '17:00', 10),
    isOnApprovedLeave: false,
  };
  // The same shift with 8 hours 20 minutes worked.
  const longDay: DayInput = { ...shortDay, punches: [shortDay.punches[0], { type: 'out', minute: toMinutes('17:20') }] };

  test('with the default rules, working over half the shift is a full day', () => {
    expect(summariseDay(shortDay).status).toBe('present');
  });

  test('raising the half-day share to 75% makes the same day a half day', () => {
    const policy = { halfDayPercent: 75, overtimeGraceMinutes: 0 };

    expect(summariseDay({ ...shortDay, policy }).status).toBe('half_day');
  });

  test('extra time within the overtime grace is not overtime; beyond it, all of it counts', () => {
    expect(summariseDay(longDay).overtimeMinutes).toBe(20);
    expect(summariseDay({ ...longDay, policy: { halfDayPercent: 50, overtimeGraceMinutes: 30 } }).overtimeMinutes).toBe(0);
    expect(summariseDay({ ...longDay, policy: { halfDayPercent: 50, overtimeGraceMinutes: 15 } }).overtimeMinutes).toBe(20);
  });
});
