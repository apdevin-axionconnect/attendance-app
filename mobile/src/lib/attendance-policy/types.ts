/**
 * Types for the attendance policy engine (Exercise 7).
 *
 * Every time in the engine is a whole number of minutes since midnight of
 * the work date, in the organisation's timezone: 09:00 is 540, and 01:30
 * the next morning is 1530. Using plain numbers keeps the engine free of
 * timezone and date maths, so its rules are easy to read and to test.
 */
import type { PunchType } from '../punches/types.ts';

export type DayStatus = 'present' | 'late' | 'half_day' | 'absent' | 'leave';

export type DayPunch = {
  type: PunchType;
  minute: number;
};

export type Shift = {
  startMinute: number;
  /** Always after startMinute. An overnight shift ends past 1440. */
  endMinute: number;
  graceMinutes: number;
};

/** The rules an organisation can set for itself. The same numbers are columns on the organisations table. */
export type AttendancePolicy = {
  /** A day is a half day when less than this share of the shift was worked. */
  halfDayPercent: number;
  /** Extra time up to this long is not overtime. Longer than that, all of it counts. */
  overtimeGraceMinutes: number;
};

/** What every organisation starts with. */
export const DEFAULT_POLICY: AttendancePolicy = { halfDayPercent: 50, overtimeGraceMinutes: 0 };

/** What the engine is given for one member on one day. */
export type DayInput = {
  /** The day's punches, oldest first, without any an admin rejected. */
  punches: DayPunch[];
  /** null when the member is not on a shift. */
  shift: Shift | null;
  isOnApprovedLeave: boolean;
  /** Left out, the default rules apply. */
  policy?: AttendancePolicy;
};

/** What was measured from the punches, before any rule judges it. */
export type DayFacts = {
  firstInMinute: number | null;
  lastOutMinute: number | null;
  workedMinutes: number;
  shift: Shift | null;
  isOnApprovedLeave: boolean;
  policy: AttendancePolicy;
};

/** The engine's answer: one row of the attendance_days table. */
export type DaySummary = {
  status: DayStatus;
  workedMinutes: number;
  overtimeMinutes: number;
  firstInMinute: number | null;
  lastOutMinute: number | null;
};

const MINUTES_PER_DAY = 24 * 60;

/** "09:30" -> 570. */
export function toMinutes(timeOfDay: string): number {
  const [hours, minutes] = timeOfDay.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Builds a Shift from clock times. An end at or before the start means overnight. */
export function createShift(startTime: string, endTime: string, graceMinutes: number): Shift {
  const startMinute = toMinutes(startTime);
  const endOnSameDay = toMinutes(endTime);
  const endMinute = endOnSameDay <= startMinute ? endOnSameDay + MINUTES_PER_DAY : endOnSameDay;
  return { startMinute, endMinute, graceMinutes };
}
