-- =====================================================================
-- Keys for the timesheet export.
--
-- A payroll or HR system has no phone and no person to sign in, so it
-- identifies itself with a key an admin creates for it. A key can read one
-- organisation's timesheets and nothing else.
--
-- Only a fingerprint (SHA-256) of each key is stored. The key itself is
-- shown once, when it is created, and cannot be recovered from this table.
--
-- Additive only: one new table.
-- =====================================================================

create table if not exists api_keys (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references organisations (id) on delete cascade,
  -- What the admin called it, for example "Payroll".
  name          text not null,
  key_hash      text not null unique,
  -- The last four characters, so an admin can tell their keys apart.
  key_ending    text not null,
  created_by    uuid references memberships (id) on delete set null,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  -- Set when an admin switches the key off. It never works again.
  revoked_at    timestamptz
);

create index if not exists api_keys_org_idx on api_keys (org_id);

-- Like the login tables, this one is not for the app's row-level role at
-- all: row-level security is on with no policies, and app_user is given no
-- access. Only the server itself reads it, in server/src/routes/export.ts.
alter table api_keys enable row level security;
revoke all on api_keys from app_user;
