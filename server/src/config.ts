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

export const config = {
  databaseUrl: requireEnv('DATABASE_URL'),
  authSecret: requireEnv('BETTER_AUTH_SECRET'),
  authBaseUrl: requireEnv('BETTER_AUTH_URL'),
  port: Number(process.env.PORT ?? 3000),
  isDevelopment: process.env.NODE_ENV === 'development',
};
