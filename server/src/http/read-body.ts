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
