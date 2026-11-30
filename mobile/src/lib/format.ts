/** Small helpers that turn dates and numbers into text for the screen. */

/** "2026-01-05T09:03:00Z" -> "9:03 AM" in the phone's own timezone and style. */
export function formatTime(isoTime: string): string {
  return new Date(isoTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** "2026-01-05" -> "Mon, 5 Jan". */
export function formatDay(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

/** 135 -> "2h 15m", 45 -> "45m". */
export function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  return `${hours}h ${minutes}m`;
}

/** A Date as "YYYY-MM-DD" in the phone's timezone, the format the API expects. */
export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** "outside geofence" -> "Outside geofence". */
export function capitalise(text: string): string {
  if (text.length === 0) {
    return text;
  }
  return text[0].toUpperCase() + text.slice(1);
}

/** A Date as "YYYY-MM", the way the reports API names a month. */
export function toMonthKey(date: Date): string {
  return toIsoDate(date).slice(0, 'YYYY-MM'.length);
}

/** Moves a "YYYY-MM" month forwards or backwards by a number of months. */
export function addMonths(monthKey: string, change: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  // Day 1, so that no month is ever skipped because it is shorter.
  return toMonthKey(new Date(year, month - 1 + change, 1));
}

/** "2026-11" -> "November 2026". */
export function formatMonth(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' });
}

/**
 * Turns a calendar date written "YYYY-MM-DD" into a Date at midnight on the
 * phone's own clock.
 *
 * new Date("2026-12-01") would not do: JavaScript reads that form as
 * midnight in UTC, which is still the 30th of November for a phone west of
 * Greenwich, so the wrong day would be shown.
 */
export function parseCalendarDate(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Moves a "YYYY-MM-DD" date forwards or backwards by a number of days. */
export function addDays(isoDate: string, change: number): string {
  const date = parseCalendarDate(isoDate);
  return toIsoDate(new Date(date.getFullYear(), date.getMonth(), date.getDate() + change));
}

/** The Monday of the week a "YYYY-MM-DD" date falls in. Weeks run Monday to Sunday. */
export function mondayOf(isoDate: string): string {
  // getDay() counts from Sunday (0), so Monday is 1 and Sunday is six days after its Monday.
  const daysSinceMonday = (parseCalendarDate(isoDate).getDay() + 6) % 7;
  return addDays(isoDate, -daysSinceMonday);
}

/** "2026-11-23" and "2026-11-29" -> "23 Nov to 29 Nov 2026". */
export function formatDateRange(firstDay: string, lastDay: string): string {
  const first = parseCalendarDate(firstDay).toLocaleDateString([], { day: 'numeric', month: 'short' });
  const last = parseCalendarDate(lastDay).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  return `${first} to ${last}`;
}
