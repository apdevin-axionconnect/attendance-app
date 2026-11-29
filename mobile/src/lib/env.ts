/**
 * Public configuration for the app. Anything prefixed EXPO_PUBLIC_ is
 * bundled into the app and readable by anyone, so only the server's
 * address belongs here, never a database URL or secret key.
 */

const apiUrl = process.env.EXPO_PUBLIC_API_URL;

if (!apiUrl) {
  throw new Error('EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env and restart Expo.');
}

export const API_URL = apiUrl;
