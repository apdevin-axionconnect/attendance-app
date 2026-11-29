/**
 * Jest configuration for the server.
 *
 * Run with: npm test            (unit tests, no database needed)
 *           npm run test:api    (also the API tests, needs TEST_DATABASE_URL)
 *
 * The server is written as ES modules in TypeScript, so two settings are
 * needed that a plain JavaScript project would not have:
 *   - extensionsToTreatAsEsm tells Jest that .ts files are ES modules
 *   - transform hands .ts files to SWC, which strips the types
 */

/**
 * Jest chooses a transformer by matching file paths against a pattern, and
 * the only form it accepts for that pattern is a regular expression. This
 * one line is the single regular expression in the project: it means
 * "file names ending in .ts".
 */
const TYPESCRIPT_FILES = '\\.ts$';

export default {
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  extensionsToTreatAsEsm: ['.ts'],
  transform: {
    [TYPESCRIPT_FILES]: ['@swc/jest', { jsc: { parser: { syntax: 'typescript' }, target: 'es2023' } }],
  },
  setupFiles: ['<rootDir>/tests/setup-environment.ts'],
  // A request travels to the database and back several times; allow for a slow connection.
  testTimeout: 60_000,
};
