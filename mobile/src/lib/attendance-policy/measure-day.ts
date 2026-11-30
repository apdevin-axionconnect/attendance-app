import { type DayFacts, type DayInput, DEFAULT_POLICY } from './types.ts';

/**
 * Step 1 of the engine: measure the day.
 *
 * Walks through the punches in order and adds up the time between each
 * clock-in and the next clock-out, minus breaks. Punches that make no sense
 * at that moment (a second clock-in, a break end with no break) are skipped.
 *
 * A missing clock-out is counted up to the end of the shift. With no shift
 * there is nothing to count up to, so that open stretch counts as zero.
 */
export function measureDay(input: DayInput): DayFacts {
  let openInMinute: number | null = null;
  let openBreakMinute: number | null = null;
  let workedMinutes = 0;
  let breakMinutes = 0;
  let firstInMinute: number | null = null;
  let lastOutMinute: number | null = null;

  for (const punch of input.punches) {
    if (punch.type === 'in' && openInMinute === null) {
      openInMinute = punch.minute;
      firstInMinute = firstInMinute ?? punch.minute;
    } else if (punch.type === 'break_start' && openInMinute !== null && openBreakMinute === null) {
      openBreakMinute = punch.minute;
    } else if (punch.type === 'break_end' && openBreakMinute !== null) {
      breakMinutes += punch.minute - openBreakMinute;
      openBreakMinute = null;
    } else if (punch.type === 'out' && openInMinute !== null) {
      if (openBreakMinute !== null) {
        // Clocked out during a break: the break ends with the clock-out.
        breakMinutes += punch.minute - openBreakMinute;
        openBreakMinute = null;
      }
      workedMinutes += punch.minute - openInMinute;
      openInMinute = null;
      lastOutMinute = punch.minute;
    }
  }

  // Missing clock-out: count up to the end of the shift, if there is one.
  const shiftEnd = input.shift?.endMinute ?? null;
  if (openInMinute !== null && shiftEnd !== null && shiftEnd > openInMinute) {
    if (openBreakMinute !== null && shiftEnd > openBreakMinute) {
      breakMinutes += shiftEnd - openBreakMinute;
    }
    workedMinutes += shiftEnd - openInMinute;
  }

  return {
    firstInMinute,
    lastOutMinute,
    workedMinutes: Math.max(0, workedMinutes - breakMinutes),
    shift: input.shift,
    isOnApprovedLeave: input.isOnApprovedLeave,
    policy: input.policy ?? DEFAULT_POLICY,
  };
}
