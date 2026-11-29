-- =====================================================================
-- OPTIONAL (Exercise 7, step 4): run the roll-up with pg_cron.
--
-- This file is NOT run by `npm run db:setup`. The API server already runs
-- the same roll-up every hour (server/src/jobs/scheduler.ts), so the app
-- works without it. Use this if you want the database to do it itself.
--
-- Before running it on Neon:
--   pg_cron only works in the database named by the setting
--   cron.database_name, which defaults to "postgres". Our tables are in
--   "neondb", so change the setting first (Neon console or Neon API,
--   project settings, Postgres setting cron.database_name = neondb), then
--   run this file in the Neon SQL editor.
--
-- pg_cron works in UTC, and organisations are in different timezones, so
-- there is no single "midnight" to schedule. The job runs every hour at
-- minute 15 instead, and rollup_recent_days() works out which local day
-- has just finished for each organisation (using organisations.timezone).
--
-- Scheduled jobs only run while the database compute is awake. If it was
-- suspended overnight, the next run catches up, because
-- rollup_recent_days() also fills in missing days from the past week.
-- =====================================================================
create extension if not exists pg_cron;

-- cron.schedule with a job name replaces any earlier job of that name,
-- so running this file again does not create a second job.
select cron.schedule('attendance-rollup', '15 * * * *', 'select rollup_recent_days()');
