import { describe, expect, test } from '@jest/globals';

import { HttpError } from './http-error.ts';
import {
  readBoolean,
  readOptionalId,
  readOptionalChoice,
  readOptionalDate,
  readOptionalNumber,
  readOptionalText,
  readPathParam,
  readRequiredChoice,
  readRequiredNumber,
  readRequiredText,
  readRequiredTime,
  readRequiredTimestamp,
} from './read-body.ts';

/** Runs the reader and returns the HTTP status of the error it throws. */
function statusOf(read: () => unknown): number | null {
  try {
    read();
    return null;
  } catch (error) {
    return error instanceof HttpError ? error.status : -1;
  }
}

describe('readRequiredText', () => {
  test('returns the trimmed text', () => {
    expect(readRequiredText({ name: '  Sunrise Bakery ' }, 'name', 80)).toBe('Sunrise Bakery');
  });

  test('rejects a missing, blank, non-text or too-long value', () => {
    expect(statusOf(() => readRequiredText({}, 'name', 80))).toBe(400);
    expect(statusOf(() => readRequiredText({ name: '   ' }, 'name', 80))).toBe(400);
    expect(statusOf(() => readRequiredText({ name: 42 }, 'name', 80))).toBe(400);
    expect(statusOf(() => readRequiredText({ name: 'x'.repeat(81) }, 'name', 80))).toBe(400);
  });

  test('copes with a body that is not an object at all', () => {
    expect(statusOf(() => readRequiredText(undefined, 'name', 80))).toBe(400);
    expect(statusOf(() => readRequiredText('just text', 'name', 80))).toBe(400);
  });
});

describe('readOptionalText', () => {
  test('returns null when the field is missing or blank', () => {
    expect(readOptionalText({}, 'reason', 300)).toBeNull();
    expect(readOptionalText({ reason: '   ' }, 'reason', 300)).toBeNull();
  });

  test('rejects text that is too long', () => {
    expect(statusOf(() => readOptionalText({ reason: 'x'.repeat(301) }, 'reason', 300))).toBe(400);
  });
});

describe('readRequiredNumber and readOptionalNumber', () => {
  test('accept a number inside the range, including both ends', () => {
    expect(readRequiredNumber({ radius: 20 }, 'radius', 20, 5000)).toBe(20);
    expect(readRequiredNumber({ radius: 5000 }, 'radius', 20, 5000)).toBe(5000);
  });

  test('reject numbers outside the range and things that are not numbers', () => {
    expect(statusOf(() => readRequiredNumber({ radius: 19 }, 'radius', 20, 5000))).toBe(400);
    expect(statusOf(() => readRequiredNumber({ radius: '100' }, 'radius', 20, 5000))).toBe(400);
    expect(statusOf(() => readRequiredNumber({ radius: Number.NaN }, 'radius', 20, 5000))).toBe(400);
    expect(statusOf(() => readRequiredNumber({ radius: Infinity }, 'radius', 20, 5000))).toBe(400);
  });

  test('an optional number may be left out', () => {
    expect(readOptionalNumber({}, 'accuracy', 0, 100)).toBeNull();
    expect(readOptionalNumber({ accuracy: null }, 'accuracy', 0, 100)).toBeNull();
  });
});

describe('readBoolean', () => {
  test('uses the fallback when the field is missing', () => {
    expect(readBoolean({}, 'is_mock', false)).toBe(false);
  });

  test('rejects anything that is not true or false', () => {
    expect(statusOf(() => readBoolean({ is_mock: 'yes' }, 'is_mock', false))).toBe(400);
  });
});

describe('readRequiredChoice and readOptionalChoice', () => {
  const roles = ['admin', 'manager', 'staff'] as const;

  test('accept a value from the list', () => {
    expect(readRequiredChoice({ role: 'manager' }, 'role', roles)).toBe('manager');
  });

  test('reject a value that is not in the list', () => {
    expect(statusOf(() => readRequiredChoice({ role: 'owner' }, 'role', roles))).toBe(400);
    expect(statusOf(() => readRequiredChoice({}, 'role', roles))).toBe(400);
  });

  test('an optional choice may be left out', () => {
    expect(readOptionalChoice({}, 'role', roles)).toBeNull();
  });
});

describe('readOptionalDate', () => {
  test('accepts a real date written as YYYY-MM-DD', () => {
    expect(readOptionalDate('2026-02-28')).toBe('2026-02-28');
    expect(readOptionalDate('2028-02-29')).toBe('2028-02-29'); // a leap year
  });

  test('returns null when nothing was sent', () => {
    expect(readOptionalDate(undefined)).toBeNull();
    expect(readOptionalDate('')).toBeNull();
  });

  test('rejects dates that do not exist', () => {
    expect(statusOf(() => readOptionalDate('2026-02-31'))).toBe(400);
    expect(statusOf(() => readOptionalDate('2026-02-29'))).toBe(400); // not a leap year
    expect(statusOf(() => readOptionalDate('2026-13-01'))).toBe(400);
  });

  test('rejects other formats', () => {
    expect(statusOf(() => readOptionalDate('tomorrow'))).toBe(400);
    expect(statusOf(() => readOptionalDate('01/02/2026'))).toBe(400);
    expect(statusOf(() => readOptionalDate('2026-1-5'))).toBe(400);
    expect(statusOf(() => readOptionalDate(20260105))).toBe(400);
  });
});

describe('readRequiredTime', () => {
  test('accepts 24-hour clock times', () => {
    expect(readRequiredTime({ start: '09:30' }, 'start')).toBe('09:30');
    expect(readRequiredTime({ start: '23:59' }, 'start')).toBe('23:59');
  });

  test('rejects anything else', () => {
    for (const bad of ['9:30', '24:00', '09:60', '0930', '9am', '09:30:00', '']) {
      expect(statusOf(() => readRequiredTime({ start: bad }, 'start'))).toBe(400);
    }
  });
});

describe('readRequiredTimestamp', () => {
  const MAX_AGE_DAYS = 30;
  const oneHourMs = 60 * 60 * 1000;

  test('accepts a recent moment and returns it in standard form', () => {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    const result = readRequiredTimestamp({ at: fiveMinutesAgo.toISOString() }, 'at', MAX_AGE_DAYS);
    expect(result).toBe(fiveMinutesAgo.toISOString());
  });

  test('rejects text that is not a time, including the special words Postgres understands', () => {
    for (const bad of ['yesterday', 'infinity', '-infinity', 'now', '', 12345]) {
      expect(statusOf(() => readRequiredTimestamp({ at: bad }, 'at', MAX_AGE_DAYS))).toBe(400);
    }
  });

  test('rejects a moment that is too old or too far in the future', () => {
    const fortyDaysAgo = new Date(Date.now() - 40 * 24 * oneHourMs).toISOString();
    const twoDaysAhead = new Date(Date.now() + 48 * oneHourMs).toISOString();
    expect(statusOf(() => readRequiredTimestamp({ at: fortyDaysAgo }, 'at', MAX_AGE_DAYS))).toBe(400);
    expect(statusOf(() => readRequiredTimestamp({ at: twoDaysAhead }, 'at', MAX_AGE_DAYS))).toBe(400);
  });
});

describe('readPathParam', () => {
  test('returns a text value and rejects anything else', () => {
    expect(readPathParam('abc')).toBe('abc');
    expect(statusOf(() => readPathParam(['a', 'b']))).toBe(400);
    expect(statusOf(() => readPathParam(undefined))).toBe(400);
  });
});

describe('readOptionalId', () => {
  test('a well-formed id is returned, and a missing one is null', () => {
    expect(readOptionalId('3f2b0c1e-9a4d-4c7e-8b1a-0123456789ab', 'site_id')).toBe('3f2b0c1e-9a4d-4c7e-8b1a-0123456789ab');
    expect(readOptionalId(undefined, 'site_id')).toBeNull();
    expect(readOptionalId('', 'site_id')).toBeNull();
  });

  test('anything else is refused: wrong length, wrong characters, hyphens in the wrong place, not text', () => {
    expect(() => readOptionalId('abc', 'site_id')).toThrow('"site_id" is not a valid id.');
    expect(() => readOptionalId('3f2b0c1e-9a4d-4c7e-8b1a-0123456789zz', 'site_id')).toThrow(HttpError);
    expect(() => readOptionalId('3f2b0c1e9-a4d-4c7e-8b1a-0123456789ab', 'site_id')).toThrow(HttpError);
    expect(() => readOptionalId(["3f2b0c1e-9a4d-4c7e-8b1a-0123456789ab"], 'site_id')).toThrow(HttpError);
    expect(() => readOptionalId("1' OR '1'='1", 'site_id')).toThrow(HttpError);
  });
});
