/**
 * Public configuration for the app. Anything prefixed EXPO_PUBLIC_ is
 * bundled into the app and readable by anyone, so only the server's
 * address belongs here, never a database URL or secret key.
 */

const apiUrl = process.env.EXPO_PUBLIC_API_URL;

if (!apiUrl) {
  throw new Error('EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env and restart Expo.');
}

/** Removes any "/" from the end, so "http://host/" and "http://host" build the same addresses. */
function withoutTrailingSlashes(url: string): string {
  let trimmed = url;
  while (trimmed.endsWith('/')) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed;
}

export const API_URL = withoutTrailingSlashes(apiUrl);
