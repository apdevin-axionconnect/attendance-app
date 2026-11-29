/**
 * Exponential backoff for the sync worker (Exercise 5).
 *
 * After each failed attempt we wait twice as long before trying again:
 * 5 s, 10 s, 20 s, 40 s ... up to 10 minutes. This keeps a phone with a bad
 * connection from hammering the server and draining its battery.
 */

const FIRST_RETRY_DELAY_MS = 5_000;
const MAX_RETRY_DELAY_MS = 10 * 60 * 1000;

/** How long to wait after the given number of failed attempts. */
export function retryDelayMs(failedAttempts: number): number {
  if (failedAttempts <= 0) {
    return 0;
  }
  const delay = FIRST_RETRY_DELAY_MS * 2 ** (failedAttempts - 1);
  return Math.min(delay, MAX_RETRY_DELAY_MS);
}

/** True when enough time has passed since the last attempt to try again. */
export function isDueForRetry(failedAttempts: number, lastAttemptAt: string | null, now: Date): boolean {
  if (lastAttemptAt === null) {
    return true;
  }
  const waitedMs = now.getTime() - new Date(lastAttemptAt).getTime();
  return waitedMs >= retryDelayMs(failedAttempts);
}
