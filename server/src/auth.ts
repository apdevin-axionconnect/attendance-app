import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';

import { config } from './config.ts';
import { pool } from './db/pool.ts';

const ONE_DAY_SECONDS = 60 * 60 * 24;

/** Must match "scheme" in mobile/app.json. */
const MOBILE_APP_ORIGIN = 'attendance://';

/** Expo Go opens the app from an exp:// address, so it is trusted in development only. */
const EXPO_GO_ORIGINS = ['exp://', 'exp://**'];

/**
 * Authentication is handled by the Better Auth library: password hashing,
 * session creation and expiry. Users and sessions are stored in our own
 * Neon database (tables "user", "session", "account", "verification").
 */
export const auth = betterAuth({
  database: pool,
  secret: config.authSecret,
  baseURL: config.authBaseUrl,

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // Exercise 1, step 6: no email confirmation while developing.
    requireEmailVerification: false,
  },

  session: {
    // A session lasts 7 days and is extended whenever it is used after a day,
    // so an active user stays signed in and an idle one is signed out.
    expiresIn: 7 * ONE_DAY_SECONDS,
    updateAge: ONE_DAY_SECONDS,
  },

  advanced: {
    // UUID ids, so profiles.id can reference "user".id (see db/schema.sql).
    database: { generateId: 'uuid' },
    // Where to read the real client address when the server sits behind a proxy (see config.ts).
    ...(config.clientIpHeader ? { ipAddress: { ipAddressHeaders: [config.clientIpHeader] } } : {}),
  },

  trustedOrigins: config.isDevelopment
    ? [MOBILE_APP_ORIGIN, ...EXPO_GO_ORIGINS]
    : [MOBILE_APP_ORIGIN],

  // Lets the mobile app keep the session in the phone's secure storage.
  plugins: [expo()],
});
