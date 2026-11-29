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

export function validateInviteCode(code: string): string | null {
  if (code.trim().length === 0) {
    return 'Enter the code your admin gave you.';
  }
  return null;
}
