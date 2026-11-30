/**
 * Form validation as plain, pure functions. Each returns an error message
 * to show under the field, or null when the value is fine.
 *
 * These checks only give fast feedback on the phone. The server validates
 * everything again, because a phone can never be trusted.
 */

/** Must match minPasswordLength in server/src/auth.ts. */
export const MIN_PASSWORD_LENGTH = 8;

const MIN_NAME_LENGTH = 2;

export function validateFullName(fullName: string): string | null {
  if (fullName.trim().length < MIN_NAME_LENGTH) {
    return 'Enter your full name.';
  }
  return null;
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (trimmed.length === 0) {
    return 'Enter your email address.';
  }
  if (!looksLikeEmail(trimmed)) {
    return 'Enter a valid email address, like name@company.com.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return null;
}

/** Shape check only: one "@", something before it, and a dotted domain after it. */
function looksLikeEmail(value: string): boolean {
  if (value.includes(' ')) {
    return false;
  }

  const parts = value.split('@');
  if (parts.length !== 2) {
    return false;
  }

  const [localPart, domain] = parts;
  if (localPart.length === 0) {
    return false;
  }

  const domainLabels = domain.split('.');
  const hasDot = domainLabels.length >= 2;
  const everyLabelFilled = domainLabels.every((label) => label.length > 0);
  return hasDot && everyLabelFilled;
}

/** Must match MAX_ORGANISATION_NAME_LENGTH in server/src/routes/organisations.ts. */
const MAX_ORGANISATION_NAME_LENGTH = 80;

export function validateOrganisationName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < MIN_NAME_LENGTH) {
    return 'Enter the name of your company or team.';
  }
  if (trimmed.length > MAX_ORGANISATION_NAME_LENGTH) {
    return `Use ${MAX_ORGANISATION_NAME_LENGTH} characters or fewer.`;
  }
  return null;
}

/** Same limits as the check constraint on sites.radius_m in db/schema.sql. */
export const MIN_RADIUS_M = 20;
export const MAX_RADIUS_M = 5000;

export function validateSiteName(name: string): string | null {
  if (name.trim().length < MIN_NAME_LENGTH) {
    return 'Enter a name for this site.';
  }
  return null;
}

/** The radius is typed as text, so it is checked as text. */
export function validateRadius(radiusText: string): string | null {
  const radius = Number(radiusText.trim());
  const isWholeNumber = radiusText.trim().length > 0 && Number.isInteger(radius);
  if (!isWholeNumber || radius < MIN_RADIUS_M || radius > MAX_RADIUS_M) {
    return `Enter a whole number from ${MIN_RADIUS_M} to ${MAX_RADIUS_M}.`;
  }
  return null;
}

export function validateInviteCode(code: string): string | null {
  if (code.trim().length === 0) {
    return 'Enter the code your admin gave you.';
  }
  return null;
}

/** Same limit as the check constraint on shifts.grace_minutes in db/schema.sql. */
const MAX_GRACE_MINUTES = 120;

export function validateShiftName(name: string): string | null {
  if (name.trim().length < MIN_NAME_LENGTH) {
    return 'Enter a name for this shift.';
  }
  return null;
}

/** Accepts a 24-hour clock time written as HH:MM, such as 09:30. */
export function validateTimeOfDay(timeText: string): string | null {
  const text = timeText.trim();
  const parts = text.split(':');
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);

  const isValid =
    text.length === 'HH:MM'.length &&
    parts.length === 2 &&
    Number.isInteger(hours) &&
    Number.isInteger(minutes) &&
    hours >= 0 &&
    hours <= 23 &&
    minutes >= 0 &&
    minutes <= 59;
  return isValid ? null : 'Use HH:MM, like 09:30.';
}

export function validateGraceMinutes(graceText: string): string | null {
  const grace = Number(graceText.trim());
  const isWholeNumber = graceText.trim().length > 0 && Number.isInteger(grace);
  if (!isWholeNumber || grace < 0 || grace > MAX_GRACE_MINUTES) {
    return `Enter a whole number from 0 to ${MAX_GRACE_MINUTES}.`;
  }
  return null;
}

/** A whole number between two limits, typed as text: "75" is fine, "7.5", "ten" and "" are not. */
export function validateWholeNumber(text: string, min: number, max: number): string | null {
  const trimmed = text.trim();
  const isDigitsOnly = trimmed.length > 0 && trimmed.split('').every((character) => '0123456789'.includes(character));
  const value = Number(trimmed);
  if (!isDigitsOnly || value < min || value > max) {
    return `Enter a whole number from ${min} to ${max}.`;
  }
  return null;
}
