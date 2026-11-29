import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';

import { API_URL } from './env';

/**
 * The one auth client for the whole app.
 *
 * After sign-in the server sends back a session token. The expoClient
 * plugin saves it with expo-secure-store (Android Keystore / iOS Keychain),
 * which is why the user is still signed in after closing the app.
 */
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [
    expoClient({
      scheme: 'attendance',
      storagePrefix: 'attendance',
      storage: SecureStore,
    }),
  ],
});

type AuthError = { status?: number; message?: string };

/** Turns a failed sign-in or sign-up into a sentence we can show the user. */
export function describeAuthError(error: AuthError): string {
  const serverAnswered = Boolean(error.status);
  if (!serverAnswered) {
    return "Can't reach the server. Check your internet connection and try again.";
  }
  return error.message ?? 'Something went wrong. Please try again.';
}
