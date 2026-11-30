import { Pool, type PoolClient } from 'pg';

import { config } from '../config.ts';

/** One shared connection pool to Neon for the whole server. */
export const pool = new Pool({ connectionString: config.databaseUrl });

// Neon closes connections that sit idle. Without this handler, Node treats
// that as an unhandled error and the whole server stops. The pool simply
// opens a new connection the next time one is needed.
pool.on('error', (error) => {
  console.error('An idle database connection was closed:', error.message);
});

/**
 * Runs database work on behalf of one signed-in user.
 *
 * Inside the transaction we switch to the restricted `app_user` role and
 * record who is calling. The row-level security policies in schema.sql read
 * that value through current_user_id(), so the database itself decides which
 * rows this user may see, even if a route forgets to filter.
 *
 * SET LOCAL lasts only until COMMIT or ROLLBACK, so the identity can never
 * leak to the next request that reuses this pooled connection.
 */
export async function withUserContext<T>(
  userId: string,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_user');
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
