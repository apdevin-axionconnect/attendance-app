// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EXAMPLE_DAYS, type ExampleDay } from './example-days.ts';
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
    shift: example.shift
      ? createShift(example.shift.start, example.shift.end, example.shift.graceMinutes)
      : null,
    isOnApprovedLeave: example.isOnApprovedLeave ?? false,
  };
}

for (const example of EXAMPLE_DAYS) {
  test(`policy: ${example.name}`, () => {
    const summary = summariseDay(toDayInput(example));
    assert.deepEqual(
      {
        status: summary.status,
        workedMinutes: summary.workedMinutes,
        overtimeMinutes: summary.overtimeMinutes,
      },
      example.expected,
    );
  });
}

test('an overnight shift ends after minute 1440', () => {
  assert.deepEqual(createShift('22:00', '06:00', 10), { startMinute: 1320, endMinute: 1800, graceMinutes: 10 });
});

test('the list of rules can be swapped (strategy pattern)', () => {
  // A company that does not track lateness or half days uses only two rules.
  const lenientRules = [new AbsentRule(), new PresentRule()];
  const lateDay = toDayInput(EXAMPLE_DAYS.find((example) => example.name === 'late beyond grace') as ExampleDay);
  assert.equal(summariseDay(lateDay, lenientRules).status, 'present');
});
