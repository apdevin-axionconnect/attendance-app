import { measureDay } from './measure-day.ts';
import { STATUS_RULES, type StatusRule } from './status-rules.ts';
import type { DayFacts, DayInput, DaySummary } from './types.ts';

/**
 * The attendance policy engine (Exercise 7): a day's punches plus a shift
 * give worked minutes, overtime and a status.
 *
 * It is made only of pure functions: the same input always gives the same
 * output and nothing outside is read or changed. That is what makes it easy
 * to unit test.
 *
 * The database has the same logic as the SQL function rollup_attendance
 * (db/migrations/004_attendance_rollup.sql). The SQL version is the one that
 * fills the attendance_days table; this TypeScript version is the readable
 * reference, and both are checked against the same example days.
 */
export function summariseDay(input: DayInput, rules: StatusRule[] = STATUS_RULES): DaySummary {
  const facts = measureDay(input);
  // PresentRule always matches, so a rule is always found.
  const matchingRule = rules.find((rule) => rule.matches(facts)) as StatusRule;

  return {
    status: matchingRule.status,
    workedMinutes: facts.workedMinutes,
    overtimeMinutes: overtimeMinutes(facts),
    firstInMinute: facts.firstInMinute,
    lastOutMinute: facts.lastOutMinute,
  };
}

/**
 * Minutes worked beyond the length of the shift. Zero without a shift, and
 * zero while the extra time is within the organisation's grace.
 */
function overtimeMinutes(facts: DayFacts): number {
  if (!facts.shift) {
    return 0;
  }
  const shiftLength = facts.shift.endMinute - facts.shift.startMinute;
  const extraMinutes = facts.workedMinutes - shiftLength;
  return extraMinutes > facts.policy.overtimeGraceMinutes ? extraMinutes : 0;
}
