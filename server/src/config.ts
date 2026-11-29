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

export const config = {
  databaseUrl: requireEnv('DATABASE_URL'),
  authSecret: requireEnv('BETTER_AUTH_SECRET'),
  authBaseUrl: requireEnv('BETTER_AUTH_URL'),
  port: Number(process.env.PORT ?? 3000),
  isDevelopment: process.env.NODE_ENV === 'development',

  /** Address of face-service/. Leave unset to run without face verification. */
  faceServiceUrl: process.env.FACE_SERVICE_URL || null,
  /** Shared secret, the same value as FACE_SERVICE_KEY in face-service/.env. */
  faceServiceKey: process.env.FACE_SERVICE_KEY ?? '',
  /** A selfie scoring below this similarity (0 to 1) is flagged as a face mismatch. */
  faceMatchThreshold: Number(process.env.FACE_MATCH_THRESHOLD ?? DEFAULT_FACE_MATCH_THRESHOLD),
};
