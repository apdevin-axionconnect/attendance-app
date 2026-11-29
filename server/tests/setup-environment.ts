/**
 * Runs before every test file, before any server code is loaded.
 *
 * Tests must never touch a database by accident. The server reads its
 * connection string from DATABASE_URL, so here it is replaced:
 *   - with TEST_DATABASE_URL when that is set (API tests then run), or
 *   - with an address nothing listens on (unit tests still load the code,
 *     and API tests skip themselves).
 *
 * Use a separate Neon branch for TEST_DATABASE_URL so that test accounts
 * never sit next to real ones.
 */
const UNREACHABLE_DATABASE = 'postgresql://nobody:nothing@127.0.0.1:1/none';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || UNREACHABLE_DATABASE;
process.env.BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET || 'test-secret-used-only-by-the-test-suite';
process.env.BETTER_AUTH_URL = 'http://127.0.0.1:3000';
// The face service is never called from tests. Face checks are covered with a stand-in.
process.env.FACE_SERVICE_URL = '';
