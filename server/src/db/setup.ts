/**
 * Database setup. Run with: npm run db:setup
 *
 * 1. Creates the login tables Better Auth needs ("user", "session", ...).
 * 2. Runs db/schema.sql once, which creates the attendance tables.
 * 3. Runs each file in db/migrations that has not been applied yet, in name
 *    order, and records it in the schema_migrations table.
 *
 * Safe to run again at any time: finished steps are skipped.
 */
import { readdir, readFile } from 'node:fs/promises';

import { getMigrations } from 'better-auth/db/migration';

import { auth } from '../auth.ts';
import { pool } from './pool.ts';

const SCHEMA_FILE = new URL('../../../db/schema.sql', import.meta.url);
const MIGRATIONS_FOLDER = new URL('../../../db/migrations/', import.meta.url);

async function attendanceTablesExist(): Promise<boolean> {
  const result = await pool.query("SELECT to_regclass('public.profiles') AS profiles_table");
  return result.rows[0].profiles_table !== null;
}

async function runSqlFile(file: URL) {
  // pg sends the whole file as one message, which Postgres runs as a single
  // transaction: if any statement fails, nothing from the file is kept.
  await pool.query(await readFile(file, 'utf8'));
}

async function setUpDatabase() {
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  console.log('Login tables are up to date.');

  if (await attendanceTablesExist()) {
    console.log('Attendance tables already exist.');
  } else {
    await runSqlFile(SCHEMA_FILE);
    console.log('Attendance tables created from db/schema.sql.');
  }

  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       file_name  text PRIMARY KEY,
       applied_at timestamptz NOT NULL DEFAULT now()
     )`,
  );
  const applied = await pool.query<{ file_name: string }>('SELECT file_name FROM schema_migrations');
  const appliedNames = applied.rows.map((row) => row.file_name);

  const migrationFiles = (await readdir(MIGRATIONS_FOLDER)).sort();
  for (const fileName of migrationFiles) {
    if (appliedNames.includes(fileName)) {
      continue;
    }
    await runSqlFile(new URL(fileName, MIGRATIONS_FOLDER));
    await pool.query('INSERT INTO schema_migrations (file_name) VALUES ($1)', [fileName]);
    console.log(`Applied ${fileName}.`);
  }
}

try {
  await setUpDatabase();
} finally {
  await pool.end();
}
