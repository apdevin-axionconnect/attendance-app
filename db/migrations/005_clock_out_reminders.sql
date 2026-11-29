-- =====================================================================
-- Exercise 8: remember which clock-out reminders were already sent.
--
-- The reminder job runs every hour. Without a record, someone who forgot
-- to clock out would get a new notification on every run.
--
-- The primary key is the guarantee: there can be only one row per member
-- per work date. The job inserts the row FIRST and sends the notification
-- only if the insert succeeded, so a second run (or two servers running at
-- once) finds the row already there and sends nothing.
-- =====================================================================
create table if not exists clock_out_reminders (
  membership_id uuid not null references memberships (id) on delete cascade,
  work_date     date not null,
  sent_at       timestamptz not null default now(),
  primary key (membership_id, work_date)
);

-- Written and read only by the server's own job. Row-level security is on
-- with no policies and no grant, so signed-in users cannot touch it at all.
alter table clock_out_reminders enable row level security;
