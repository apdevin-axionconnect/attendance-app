import type { DayFacts, DayStatus } from './types.ts';

/**
 * Step 2 of the engine: decide the day's status.
 *
 * This is the strategy pattern. Each rule is its own small class behind the
 * shared StatusRule interface, and the engine asks them one by one. Adding a
 * new status (say "holiday") means writing one new class and adding it to
 * the list at the bottom; no existing rule has to change.
 */
export interface StatusRule {
  /** The status this rule gives a day. */
  readonly status: DayStatus;
  /** True when this rule applies to the measured day. */
  matches(facts: DayFacts): boolean;
}

/** No punches, and the member has approved leave covering this date. */
export class LeaveRule implements StatusRule {
  readonly status = 'leave';

  matches(facts: DayFacts): boolean {
    return facts.firstInMinute === null && facts.isOnApprovedLeave;
  }
}

/** The member never clocked in. */
export class AbsentRule implements StatusRule {
  readonly status = 'absent';

  matches(facts: DayFacts): boolean {
    return facts.firstInMinute === null;
  }
}

/** The member worked less than the organisation's half-day share of their shift (half, unless changed). */
export class HalfDayRule implements StatusRule {
  readonly status = 'half_day';

  matches(facts: DayFacts): boolean {
    if (!facts.shift) {
      return false;
    }
    const shiftLength = facts.shift.endMinute - facts.shift.startMinute;
    return facts.workedMinutes * 100 < shiftLength * facts.policy.halfDayPercent;
  }
}

/** The first clock-in came after the shift start plus the grace period. */
export class LateRule implements StatusRule {
  readonly status = 'late';

  matches(facts: DayFacts): boolean {
    if (!facts.shift || facts.firstInMinute === null) {
      return false;
    }
    return facts.firstInMinute > facts.shift.startMinute + facts.shift.graceMinutes;
  }
}

/** Nothing above applied: an ordinary day at work. */
export class PresentRule implements StatusRule {
  readonly status = 'present';

  matches(): boolean {
    return true;
  }
}

/** The rules in the order they are tried. The first one that matches wins. */
export const STATUS_RULES: StatusRule[] = [
  new LeaveRule(),
  new AbsentRule(),
  new HalfDayRule(),
  new LateRule(),
  new PresentRule(),
];
