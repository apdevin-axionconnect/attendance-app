/**
 * The punch state machine (Exercise 4).
 *
 *            in                break_start
 *   OUT ------------> IN ------------------> ON_BREAK
 *    ^                |  ^                      |
 *    |      out       |  |      break_end       |
 *    +----------------+  +----------------------+
 *
 * A person is always in exactly one state. Each state allows only certain
 * punches, so the screen can offer only the buttons that make sense: you
 * cannot clock out before clocking in, or end a break you never started.
 */
import type { PunchType } from './types.ts';

export type WorkState = 'out' | 'in' | 'on_break';

/** For each state: which punches are allowed, and the state each one leads to. */
const TRANSITIONS: Record<WorkState, Partial<Record<PunchType, WorkState>>> = {
  out: { in: 'in' },
  in: { break_start: 'on_break', out: 'out' },
  on_break: { break_end: 'in' },
};

export const WORK_STATE_LABELS: Record<WorkState, string> = {
  out: 'Clocked out',
  in: 'Clocked in',
  on_break: 'On a break',
};

/** The punches the person may make next. The first one is the main action. */
export function allowedPunches(state: WorkState): PunchType[] {
  return Object.keys(TRANSITIONS[state]) as PunchType[];
}

export function canPunch(state: WorkState, punch: PunchType): boolean {
  return TRANSITIONS[state][punch] !== undefined;
}

/** The state after a punch. A punch that is not allowed leaves the state unchanged. */
export function applyPunch(state: WorkState, punch: PunchType): WorkState {
  return TRANSITIONS[state][punch] ?? state;
}

/** Replays a day's punches, oldest first, to find the state the person is in now. */
export function stateAfterPunches(punches: PunchType[]): WorkState {
  return punches.reduce(applyPunch, 'out' as WorkState);
}
