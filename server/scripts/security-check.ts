/**
 * Security and data checks for Exercise 10.
 *
 * Run with: npm run check:security   (in server/, needs the database)
 *
 * The exercise sheet uses the Supabase security advisor. On Neon we ask the
 * database the same questions directly. Each check is a query that should
 * return no rows; any row it does return is a problem to fix.
 */
import { pool } from '../src/db/pool.ts';

type Check = {
  name: string;
  /** Must return zero rows when everything is fine. */
  sql: string;
};

const CHECKS: Check[] = [
  {
    name: 'Every table the app role can reach has row-level security switched on',
    sql: `
      SELECT c.relname AS table_name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind = 'r'
         AND has_table_privilege('app_user', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
         AND NOT c.relrowsecurity`,
  },
  {
    name: 'The app role cannot reach the login tables (password hashes, session tokens)',
    sql: `
      SELECT c.relname AS table_name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relname IN ('user', 'session', 'account', 'verification')
         AND has_table_privilege('app_user', c.oid, 'SELECT, INSERT, UPDATE, DELETE')`,
  },
  {
    name: 'The selfie table is private: row-level security is on and it has policies',
    sql: `
      SELECT 'selfies' AS table_name
       WHERE NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.selfies'::regclass)
          OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'selfies')`,
  },
  {
    name: 'Nobody can insert into punches directly (only through clock_punch)',
    sql: `
      SELECT policyname
        FROM pg_policies
       WHERE schemaname = 'public' AND tablename = 'punches' AND cmd IN ('INSERT', 'ALL')`,
  },
  {
    name: 'The app role is not a superuser and cannot bypass row-level security',
    sql: `SELECT rolname FROM pg_roles WHERE rolname = 'app_user' AND (rolsuper OR rolbypassrls)`,
  },
  {
    // The proof asked for in Exercise 10: zero duplicate punches.
    name: 'Zero duplicate punches (same member, same client_event_id)',
    sql: `
      SELECT membership_id, client_event_id, count(*) AS copies
        FROM punches
       GROUP BY membership_id, client_event_id
      HAVING count(*) > 1`,
  },
];

async function main() {
  let problems = 0;

  try {
    for (const check of CHECKS) {
      const result = await pool.query(check.sql);
      if (result.rowCount === 0) {
        console.log(`ok    ${check.name}`);
      } else {
        problems += 1;
        console.log(`FAIL  ${check.name}`);
        console.log(result.rows);
      }
    }

    const totals = await pool.query(
      `SELECT (SELECT count(*) FROM punches)::int AS punches,
              (SELECT count(*) FROM punches WHERE status = 'flagged')::int AS flagged_now,
              (SELECT count(*) FROM punches WHERE is_offline)::int AS synced_offline`,
    );
    console.log('\nPunches in the database:', totals.rows[0]);
  } finally {
    await pool.end();
  }

  console.log(problems === 0 ? '\nAll checks passed.' : `\n${problems} check(s) failed.`);
  process.exitCode = problems === 0 ? 0 : 1;
}

await main();
