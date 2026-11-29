import { addMonths, capitalise, formatMinutes, parseCalendarDate, toIsoDate, toMonthKey } from './format.ts';

describe('formatMinutes', () => {
  test('shows hours only when there are any', () => {
    expect(formatMinutes(0)).toBe('0m');
    expect(formatMinutes(45)).toBe('45m');
    expect(formatMinutes(60)).toBe('1h 0m');
    expect(formatMinutes(135)).toBe('2h 15m');
  });
});

describe('dates for the API', () => {
  test('toIsoDate writes the phone-local date with leading zeros', () => {
    expect(toIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(toIsoDate(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  test('toMonthKey is the year and month', () => {
    expect(toMonthKey(new Date(2026, 10, 30))).toBe('2026-11');
  });
});

describe('addMonths', () => {
  test('moves forwards and backwards', () => {
    expect(addMonths('2026-11', 1)).toBe('2026-12');
    expect(addMonths('2026-11', -1)).toBe('2026-10');
  });

  test('crosses the year boundary in both directions', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
});

describe('parseCalendarDate', () => {
  test('gives midnight on the phone\'s own clock, so the day shown is the day written', () => {
    const date = parseCalendarDate('2026-12-01');

    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(11);
    expect(date.getDate()).toBe(1);
    expect(date.getHours()).toBe(0);
  });

  test('round-trips with toIsoDate', () => {
    expect(toIsoDate(parseCalendarDate('2026-02-28'))).toBe('2026-02-28');
  });
});

describe('capitalise', () => {
  test('raises the first letter and copes with empty text', () => {
    expect(capitalise('outside geofence')).toBe('Outside geofence');
    expect(capitalise('')).toBe('');
  });
});
