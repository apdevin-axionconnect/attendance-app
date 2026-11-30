import { HttpError } from './http-error.ts';

/**
 * Reads one text field from a JSON request body. Never trust what the phone
 * sends: the value must be a string, non-empty after trimming, and not
 * longer than maxLength.
 */
export function readRequiredText(body: unknown, field: string, maxLength: number): string {
  const value = readField(body, field);
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HttpError(400, `"${field}" is required.`);
  }

  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new HttpError(400, `"${field}" must be ${maxLength} characters or fewer.`);
  }
  return trimmed;
}

/** Reads a number field that must lie between min and max (inclusive). */
export function readRequiredNumber(body: unknown, field: string, min: number, max: number): number {
  const value = readField(body, field);
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new HttpError(400, `"${field}" must be a number between ${min} and ${max}.`);
  }
  return value;
}

/** Reads a true/false field. Returns the fallback when the field was not sent. */
export function readBoolean(body: unknown, field: string, fallback: boolean): boolean {
  const value = readField(body, field);
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value !== 'boolean') {
    throw new HttpError(400, `"${field}" must be true or false.`);
  }
  return value;
}

/** Reads a text field that may be left out. Returns null when it is missing or blank. */
export function readOptionalText(body: unknown, field: string, maxLength: number): string | null {
  const value = readField(body, field);
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new HttpError(400, `"${field}" must be text of ${maxLength} characters or fewer.`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Reads an optional field that must be one of a fixed list of values,
 * such as a role. Returns null when the field was not sent.
 */
export function readOptionalChoice<Choice extends string>(
  body: unknown,
  field: string,
  choices: readonly Choice[],
): Choice | null {
  const value = readField(body, field);
  if (value === undefined) {
    return null;
  }

  const match = choices.find((choice) => choice === value);
  if (!match) {
    throw new HttpError(400, `"${field}" must be one of: ${choices.join(', ')}.`);
  }
  return match;
}

function readField(body: unknown, field: string): unknown {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  return (body as Record<string, unknown>)[field];
}

/** Reads one ":name" part of the URL, such as the id in /api/sites/:siteId. */
export function readPathParam(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'That address is not valid.');
  }
  return value;
}

/** Reads a number field that may be left out. Returns null when it is missing. */
export function readOptionalNumber(body: unknown, field: string, min: number, max: number): number | null {
  const value = readField(body, field);
  if (value === undefined || value === null) {
    return null;
  }
  return readRequiredNumber(body, field, min, max);
}

/** Reads a field that must be one of a fixed list of values. */
export function readRequiredChoice<Choice extends string>(
  body: unknown,
  field: string,
  choices: readonly Choice[],
): Choice {
  const choice = readOptionalChoice(body, field, choices);
  if (choice === null) {
    throw new HttpError(400, `"${field}" is required.`);
  }
  return choice;
}

const ISO_DATE_LENGTH = 'YYYY-MM-DD'.length;

const UUID_LENGTH = 36;
const UUID_HYPHEN_POSITIONS = [8, 13, 18, 23];
const HEX_DIGITS = '0123456789abcdefABCDEF';

/**
 * Reads an optional id (a UUID such as "3f2b0c1e-...") from the query
 * string. Returns null when it was not sent. Anything else that is not
 * shaped like an id is refused here, with a clear message, instead of
 * reaching the database as a confusing error.
 */
export function readOptionalId(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const isId =
    typeof value === 'string' &&
    value.length === UUID_LENGTH &&
    value.split('').every((character, position) =>
      UUID_HYPHEN_POSITIONS.includes(position) ? character === '-' : HEX_DIGITS.includes(character),
    );
  if (!isId) {
    throw new HttpError(400, `"${field}" is not a valid id.`);
  }
  return value;
}

/**
 * Reads an optional calendar date written as YYYY-MM-DD, for example from
 * the query string. Returns null when it was not sent.
 */
export function readOptionalDate(value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const looksLikeDate =
    typeof value === 'string' &&
    value.length === ISO_DATE_LENGTH &&
    value[4] === '-' &&
    value[7] === '-' &&
    isRealCalendarDate(value);
  if (!looksLikeDate) {
    throw new HttpError(400, 'Dates must be written as YYYY-MM-DD.');
  }
  return value;
}

/**
 * True for dates that exist. JavaScript quietly turns "2026-02-31" into the
 * 3rd of March, so the date is converted and back: only a real date comes
 * out the same as it went in.
 */
function isRealCalendarDate(value: string): boolean {
  const milliseconds = Date.parse(value);
  if (Number.isNaN(milliseconds)) {
    return false;
  }
  return new Date(milliseconds).toISOString().slice(0, ISO_DATE_LENGTH) === value;
}

/** Like readOptionalDate, but the date must be present. */
export function readRequiredDate(value: unknown, field: string): string {
  const date = readOptionalDate(value);
  if (date === null) {
    throw new HttpError(400, `"${field}" is required, written as YYYY-MM-DD.`);
  }
  return date;
}

/** Reads a time of day written as "HH:MM" on the 24-hour clock, such as "09:30". */
export function readRequiredTime(body: unknown, field: string): string {
  const value = readField(body, field);
  if (typeof value !== 'string' || !isTimeOfDay(value)) {
    throw new HttpError(400, `"${field}" must be a time written as HH:MM, for example 09:30.`);
  }
  return value;
}

function isTimeOfDay(value: string): boolean {
  const parts = value.split(':');
  if (value.length !== 'HH:MM'.length || parts.length !== 2) {
    return false;
  }
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  return Number.isInteger(hours) && Number.isInteger(minutes) && hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

/** Reads a required YYYY-MM-DD date from a JSON request body. */
export function readRequiredDateField(body: unknown, field: string): string {
  return readRequiredDate(readField(body, field), field);
}

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
/** A phone's clock may run slightly ahead; beyond this the time is simply wrong. */
const MAX_FUTURE_SKEW_MS = MILLISECONDS_PER_DAY;

/**
 * Reads a moment in time sent as an ISO string, such as
 * "2026-01-05T09:00:00.000Z", and returns it in that same standard form.
 *
 * The value is parsed here rather than handed to the database as text,
 * because Postgres also accepts special words such as "infinity" as times.
 * It must not be older than maxAgeDays or more than a day in the future.
 */
export function readRequiredTimestamp(body: unknown, field: string, maxAgeDays: number): string {
  const value = readField(body, field);
  const milliseconds = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(milliseconds)) {
    throw new HttpError(400, `"${field}" must be a date and time, for example 2026-01-05T09:00:00Z.`);
  }

  const now = Date.now();
  const isTooOld = milliseconds < now - maxAgeDays * MILLISECONDS_PER_DAY;
  const isTooFarAhead = milliseconds > now + MAX_FUTURE_SKEW_MS;
  if (isTooOld || isTooFarAhead) {
    throw new HttpError(400, `"${field}" is too far from the current time to be accepted.`);
  }
  return new Date(milliseconds).toISOString();
}
