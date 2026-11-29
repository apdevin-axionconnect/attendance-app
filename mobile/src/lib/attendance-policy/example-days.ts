import type { PunchType } from '../punches/types.ts';
import type { DayStatus } from './types.ts';

/**
 * Example days with the answer each should give.
 *
 * The same list is run through the TypeScript engine (policy-engine.test.ts)
 * and through the SQL function rollup_attendance on the real database, so
 * the two implementations are proven to agree.
 *
 * Punch times are clock times on the work date. A time marked nextDay is
 * after midnight, which is how an overnight shift is written.
 */
export type ExampleDay = {
  name: string;
  /** null = the member has no shift. */
  shift: { start: string; end: string; graceMinutes: number } | null;
  punches: { type: PunchType; time: string; nextDay?: boolean }[];
  isOnApprovedLeave?: boolean;
  expected: { status: DayStatus; workedMinutes: number; overtimeMinutes: number };
};

const DAY_SHIFT = { start: '09:00', end: '17:00', graceMinutes: 10 };
const NIGHT_SHIFT = { start: '22:00', end: '06:00', graceMinutes: 10 };

export const EXAMPLE_DAYS: ExampleDay[] = [
  {
    name: 'on time',
    shift: DAY_SHIFT,
    punches: [
      { type: 'in', time: '08:58' },
      { type: 'out', time: '17:03' },
    ],
    expected: { status: 'present', workedMinutes: 485, overtimeMinutes: 5 },
  },
  {
    name: 'inside the grace period is not late',
    shift: DAY_SHIFT,
    punches: [
      { type: 'in', time: '09:10' },
      { type: 'out', time: '17:00' },
    ],
    expected: { status: 'present', workedMinutes: 470, overtimeMinutes: 0 },
  },
  {
    name: 'late beyond grace',
    shift: DAY_SHIFT,
    punches: [
      { type: 'in', time: '09:11' },
      { type: 'out', time: '17:00' },
    ],
    expected: { status: 'late', workedMinutes: 469, overtimeMinutes: 0 },
  },
  {
    name: 'missing clock-out counts up to the end of the shift',
    shift: DAY_SHIFT,
    punches: [{ type: 'in', time: '09:00' }],
    expected: { status: 'present', workedMinutes: 480, overtimeMinutes: 0 },
  },
  {
    name: 'overnight shift stays on one work date',
    shift: NIGHT_SHIFT,
    punches: [
      { type: 'in', time: '21:55' },
      { type: 'out', time: '06:05', nextDay: true },
    ],
    expected: { status: 'present', workedMinutes: 490, overtimeMinutes: 10 },
  },
  {
    name: 'two in and out pairs in one day',
    shift: DAY_SHIFT,
    punches: [
      { type: 'in', time: '09:00' },
      { type: 'out', time: '12:00' },
      { type: 'in', time: '13:00' },
      { type: 'out', time: '17:00' },
    ],
    expected: { status: 'present', workedMinutes: 420, overtimeMinutes: 0 },
  },
  {
    name: 'a break is not counted as work',
    shift: DAY_SHIFT,
    punches: [
      { type: 'in', time: '09:00' },
      { type: 'break_start', time: '13:00' },
      { type: 'break_end', time: '13:30' },
      { type: 'out', time: '17:00' },
    ],
    expected: { status: 'present', workedMinutes: 450, overtimeMinutes: 0 },
  },
  {
    name: 'less than half the shift is a half day',
    shift: DAY_SHIFT,
    punches: [
      { type: 'in', time: '09:00' },
      { type: 'out', time: '12:00' },
    ],
    expected: { status: 'half_day', workedMinutes: 180, overtimeMinutes: 0 },
  },
  {
    name: 'no punches is absent',
    shift: DAY_SHIFT,
    punches: [],
    expected: { status: 'absent', workedMinutes: 0, overtimeMinutes: 0 },
  },
  {
    name: 'no punches on approved leave is leave',
    shift: DAY_SHIFT,
    punches: [],
    isOnApprovedLeave: true,
    expected: { status: 'leave', workedMinutes: 0, overtimeMinutes: 0 },
  },
  {
    name: 'without a shift, any clock-in is present',
    shift: null,
    punches: [
      { type: 'in', time: '11:00' },
      { type: 'out', time: '15:00' },
    ],
    expected: { status: 'present', workedMinutes: 240, overtimeMinutes: 0 },
  },
];
