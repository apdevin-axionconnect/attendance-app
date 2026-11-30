/**
 * All environment variables are read here, once, so the rest of the code
 * never touches process.env and a missing value fails at start-up.
 */

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

/**
 * Provisional value: the threshold OpenCV recommends for this face model.
 * Replace it with one measured on your own photos, using
 * face-service/measure_threshold.py (Exercise 9, step 5).
 */
const DEFAULT_FACE_MATCH_THRESHOLD = 0.363;

const DEFAULT_SELFIE_RETENTION_DAYS = 90;

const authBaseUrl = requireEnv('BETTER_AUTH_URL');
const isProduction = process.env.NODE_ENV === 'production';

// A public https address means real users. Outside production mode the login
// rate limiter is off and Expo Go addresses are trusted, so refuse to start
// rather than run a live system with its guards down.
if (authBaseUrl.startsWith('https://') && !isProduction) {
  throw new Error('BETTER_AUTH_URL is an https address, so NODE_ENV must be "production".');
}

export const config = {
  databaseUrl: requireEnv('DATABASE_URL'),
  authSecret: requireEnv('BETTER_AUTH_SECRET'),
  authBaseUrl,
  port: Number(process.env.PORT ?? 3000),
  isDevelopment: process.env.NODE_ENV === 'development',

  /**
   * Behind a proxy every request seems to come from the proxy itself. This
   * names the header in which the proxy passes on the real client address, so
   * the login rate limiter counts per person and not everyone together.
   * Unset, the sign-in library's own default ("x-forwarded-for") is used,
   * which is what most hosts send.
   */
  clientIpHeader: process.env.CLIENT_IP_HEADER || null,

  /** Address of face-service/. Leave unset to run without face verification. */
  faceServiceUrl: process.env.FACE_SERVICE_URL || null,
  /** Shared secret, the same value as FACE_SERVICE_KEY in face-service/.env. */
  faceServiceKey: process.env.FACE_SERVICE_KEY ?? '',
  /** A selfie scoring below this similarity (0 to 1) is flagged as a face mismatch. */
  faceMatchThreshold: Number(process.env.FACE_MATCH_THRESHOLD ?? DEFAULT_FACE_MATCH_THRESHOLD),

  /** Selfies older than this many days are deleted by a background job. */
  selfieRetentionDays: Number(process.env.SELFIE_RETENTION_DAYS ?? DEFAULT_SELFIE_RETENTION_DAYS),
};
