-- =====================================================================
-- Attendance app (face + location clock-in) — database schema
-- Target: Neon (Postgres 15+). Run with `npm run db:setup` in server/,
-- which first creates the login tables ("user", "session", ...) this file
-- builds on.
-- Order: extensions -> enums -> tables -> indexes -> functions/RPCs -> RLS
-- =====================================================================

create extension if not exists vector;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type member_role   as enum ('admin', 'manager', 'staff');
create type member_status as enum ('invited', 'active', 'removed');
create type punch_type    as enum ('in', 'out', 'break_start', 'break_end');
create type punch_status  as enum ('accepted', 'flagged', 'rejected');
create type day_status    as enum ('present', 'late', 'half_day', 'absent', 'leave', 'holiday', 'week_off');
create type leave_status  as enum ('pending', 'approved', 'rejected', 'cancelled');

-- ---------------------------------------------------------------------
-- 1. organisations — one row per tenant (company / shop / lab)
-- ---------------------------------------------------------------------
create table organisations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  timezone    text not null default 'Asia/Kolkata',
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. profiles — app-level user data, 1:1 with the login table "user"
-- ---------------------------------------------------------------------
create table profiles (
  id          uuid primary key references "user" (id) on delete cascade,
  full_name   text not null,
  phone       text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. memberships — a user's role inside one organisation
--    (a person can belong to several organisations)
-- ---------------------------------------------------------------------
create table memberships (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organisations (id) on delete cascade,
  user_id        uuid not null references profiles (id) on delete cascade,
  role           member_role   not null default 'staff',
  status         member_status not null default 'active',
  employee_code  text,
  joined_at      timestamptz not null default now(),
  unique (org_id, user_id),
  unique (org_id, employee_code)
);

-- ---------------------------------------------------------------------
-- 4. sites — a work location with a circular geofence
-- ---------------------------------------------------------------------
create table sites (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organisations (id) on delete cascade,
  name        text not null,
  latitude    double precision not null check (latitude  between -90  and 90),
  longitude   double precision not null check (longitude between -180 and 180),
  radius_m    integer not null default 100 check (radius_m between 20 and 5000),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. site_assignments — which staff may clock in at which site
-- ---------------------------------------------------------------------
create table site_assignments (
  site_id        uuid not null references sites (id) on delete cascade,
  membership_id  uuid not null references memberships (id) on delete cascade,
  primary key (site_id, membership_id)
);

-- ---------------------------------------------------------------------
-- 6. shifts + 7. shift_assignments — working hours and who is on them
-- ---------------------------------------------------------------------
create table shifts (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organisations (id) on delete cascade,
  name           text not null,
  start_time     time not null,
  end_time       time not null,              -- end < start means an overnight shift
  grace_minutes  integer not null default 10 check (grace_minutes between 0 and 120),
  unique (org_id, name)
);

create table shift_assignments (
  id              uuid primary key default gen_random_uuid(),
  membership_id   uuid not null references memberships (id) on delete cascade,
  shift_id        uuid not null references shifts (id) on delete cascade,
  effective_from  date not null,
  effective_to    date,                       -- null = still current
  check (effective_to is null or effective_to >= effective_from)
);

-- ---------------------------------------------------------------------
-- 8. face_enrolments — one active face embedding per member (version 2)
--    Store the embedding, not the photo. Delete the row when staff leave.
--    vector(512) must match the face model's output size.
-- ---------------------------------------------------------------------
create table face_enrolments (
  id             uuid primary key default gen_random_uuid(),
  membership_id  uuid not null references memberships (id) on delete cascade,
  embedding      vector(512) not null,
  model_version  text not null,
  consent_at     timestamptz not null,        -- when the person agreed to face capture
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 9. punches — append-only log of every clock event (source of truth)
--    client_event_id is generated on the phone, so a retried or
--    offline-synced request can never create a duplicate.
-- ---------------------------------------------------------------------
create table punches (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references organisations (id) on delete cascade,
  membership_id     uuid not null references memberships (id) on delete cascade,
  site_id           uuid not null references sites (id),
  type              punch_type   not null,
  status            punch_status not null default 'accepted',
  client_event_id   uuid not null,
  device_time       timestamptz not null,              -- what the phone said
  server_time       timestamptz not null default now(),-- what we trust
  latitude          double precision not null,
  longitude         double precision not null,
  accuracy_m        real,
  distance_m        real,                               -- from site centre
  is_mock_location  boolean not null default false,
  is_offline        boolean not null default false,     -- captured offline, synced later
  selfie_path       text,                               -- storage object path
  face_score        real check (face_score between 0 and 1),
  liveness_passed   boolean,
  flag_reason       text,
  unique (membership_id, client_event_id)
);

-- ---------------------------------------------------------------------
-- 10. attendance_days — one row per member per day, derived from punches
--     by a scheduled roll-up job. Reports read this, never raw punches.
-- ---------------------------------------------------------------------
create table attendance_days (
  membership_id     uuid not null references memberships (id) on delete cascade,
  work_date         date not null,
  org_id            uuid not null references organisations (id) on delete cascade,
  site_id           uuid references sites (id),
  first_in          timestamptz,
  last_out          timestamptz,
  worked_minutes    integer not null default 0 check (worked_minutes >= 0),
  overtime_minutes  integer not null default 0 check (overtime_minutes >= 0),
  status            day_status not null,
  updated_at        timestamptz not null default now(),
  primary key (membership_id, work_date)
);

-- ---------------------------------------------------------------------
-- 11. leave_requests
-- ---------------------------------------------------------------------
create table leave_requests (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organisations (id) on delete cascade,
  membership_id  uuid not null references memberships (id) on delete cascade,
  start_date     date not null,
  end_date       date not null,
  reason         text,
  status         leave_status not null default 'pending',
  decided_by     uuid references memberships (id),
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  check (end_date >= start_date)
);

-- ---------------------------------------------------------------------
-- 12. push_tokens — device tokens for reminders
-- ---------------------------------------------------------------------
create table push_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles (id) on delete cascade,
  token       text not null unique,
  platform    text not null check (platform in ('android', 'ios')),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------
create index memberships_user_idx        on memberships (user_id);
create index sites_org_idx               on sites (org_id);
create index site_assignments_member_idx on site_assignments (membership_id);
create index shift_assignments_member_idx on shift_assignments (membership_id, effective_from);
create index punches_org_time_idx        on punches (org_id, server_time desc);
create index punches_member_time_idx     on punches (membership_id, server_time desc);
create index punches_flagged_idx         on punches (org_id, server_time desc) where status <> 'accepted';
create index attendance_days_org_date_idx on attendance_days (org_id, work_date);
create index leave_requests_org_status_idx on leave_requests (org_id, status);
create index push_tokens_user_idx        on push_tokens (user_id);

-- only one active face per member
create unique index face_enrolments_one_active_idx
  on face_enrolments (membership_id) where is_active;

-- ---------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------

-- Distance in metres between two GPS points (haversine).
create or replace function distance_m(lat1 double precision, lon1 double precision,
                                      lat2 double precision, lon2 double precision)
returns double precision
language sql immutable
as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) *
    power(sin(radians(lon2 - lon1) / 2), 2)
  ));
$$;

-- Who is calling? The API server stores the signed-in user's id in the
-- transaction setting app.user_id before every query (see
-- server/src/db/pool.ts). Returns null when nobody is signed in.
create or replace function current_user_id()
returns uuid
language sql stable
as $$
  select nullif(current_setting('app.user_id', true), '')::uuid;
$$;

-- Tenant checks used by the policies below. SECURITY DEFINER lets them
-- read memberships without triggering that table's own policies.
create or replace function is_org_member(p_org uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from memberships
    where org_id = p_org and user_id = current_user_id() and status = 'active'
  );
$$;

create or replace function is_org_admin(p_org uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from memberships
    where org_id = p_org and user_id = current_user_id()
      and status = 'active' and role in ('admin', 'manager')
  );
$$;

create or replace function owns_membership(p_membership uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from memberships
    where id = p_membership and user_id = current_user_id() and status = 'active'
  );
$$;

create or replace function membership_org(p_membership uuid)
returns uuid
language sql stable security definer set search_path = public
as $$
  select org_id from memberships where id = p_membership;
$$;

-- True when the caller is an admin/manager of an organisation p_user belongs to.
create or replace function is_admin_of_user(p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from memberships target
    join memberships me on me.org_id = target.org_id
    where target.user_id = p_user
      and me.user_id = current_user_id()
      and me.status = 'active' and me.role in ('admin', 'manager')
  );
$$;

-- ---------------------------------------------------------------------
-- Sign-up: create the profile row automatically for every new auth user
-- ---------------------------------------------------------------------
create or replace function handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into profiles (id, full_name)
  values (new.id, coalesce(new.name, ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on "user"
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------
-- RPC: create an organisation and make the caller its first admin.
-- Called by the API server on behalf of the signed-in user.
-- ---------------------------------------------------------------------
create or replace function create_organisation(p_name text, p_timezone text default 'Asia/Kolkata')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_org uuid;
begin
  if current_user_id() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into organisations (name, timezone) values (p_name, p_timezone) returning id into v_org;
  insert into memberships (org_id, user_id, role) values (v_org, current_user_id(), 'admin');
  return v_org;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: clock in / out. The phone never inserts into punches directly,
-- so it cannot fake the distance, the status or the server time.
--   * checks the caller owns the membership and is assigned to the site
--   * computes distance from the site centre on the server
--   * flags (does not drop) punches outside the geofence or with mock GPS
--   * is idempotent: the same client_event_id returns the first punch
-- ---------------------------------------------------------------------
create or replace function clock_punch(
  p_membership      uuid,
  p_site            uuid,
  p_type            punch_type,
  p_client_event_id uuid,
  p_device_time     timestamptz,
  p_latitude        double precision,
  p_longitude       double precision,
  p_accuracy_m      real    default null,
  p_is_mock         boolean default false,
  p_is_offline      boolean default false,
  p_selfie_path     text    default null
)
returns punches
language plpgsql security definer set search_path = public
as $$
declare
  v_site    sites;
  v_dist    double precision;
  v_status  punch_status := 'accepted';
  v_reason  text;
  v_row     punches;
begin
  if not owns_membership(p_membership) then
    raise exception 'not your membership' using errcode = '42501';
  end if;

  select s.* into v_site
  from sites s
  join site_assignments a on a.site_id = s.id
  where s.id = p_site and a.membership_id = p_membership and s.is_active;
  if not found then
    raise exception 'site not assigned to this member' using errcode = '42501';
  end if;

  v_dist := distance_m(p_latitude, p_longitude, v_site.latitude, v_site.longitude);

  if p_is_mock then
    v_status := 'flagged'; v_reason := 'mock location';
  elsif v_dist > v_site.radius_m then
    v_status := 'flagged'; v_reason := 'outside geofence';
  end if;

  insert into punches (org_id, membership_id, site_id, type, status, client_event_id,
                       device_time, latitude, longitude, accuracy_m, distance_m,
                       is_mock_location, is_offline, selfie_path, flag_reason)
  values (v_site.org_id, p_membership, p_site, p_type, v_status, p_client_event_id,
          p_device_time, p_latitude, p_longitude, p_accuracy_m, v_dist,
          p_is_mock, p_is_offline, p_selfie_path, v_reason)
  on conflict (membership_id, client_event_id) do nothing
  returning * into v_row;

  if v_row.id is null then            -- retry of an event we already stored
    select * into v_row from punches
    where membership_id = p_membership and client_event_id = p_client_event_id;
  end if;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------
-- Row-level security: every table is scoped to the caller's organisation.
-- Rule of thumb: staff read their own rows, admins/managers read and
-- manage everything inside their organisation, nobody sees other tenants.
-- ---------------------------------------------------------------------
alter table organisations     enable row level security;
alter table profiles          enable row level security;
alter table memberships       enable row level security;
alter table sites             enable row level security;
alter table site_assignments  enable row level security;
alter table shifts            enable row level security;
alter table shift_assignments enable row level security;
alter table face_enrolments   enable row level security;
alter table punches           enable row level security;
alter table attendance_days   enable row level security;
alter table leave_requests    enable row level security;
alter table push_tokens       enable row level security;

-- organisations
create policy org_read   on organisations for select using (is_org_member(id));
create policy org_update on organisations for update using (is_org_admin(id));

-- profiles: your own, plus admins/managers can read their staff's
create policy profile_self on profiles for all
  using (id = current_user_id()) with check (id = current_user_id());
create policy profile_admin_read on profiles for select
  using (is_admin_of_user(id));

-- memberships
create policy membership_read   on memberships for select
  using (user_id = current_user_id() or is_org_admin(org_id));
create policy membership_manage on memberships for all
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));

-- sites
create policy site_read   on sites for select using (is_org_member(org_id));
create policy site_manage on sites for all
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));

-- site_assignments
create policy site_assign_read on site_assignments for select
  using (owns_membership(membership_id) or is_org_admin(membership_org(membership_id)));
create policy site_assign_manage on site_assignments for all
  using (is_org_admin(membership_org(membership_id)))
  with check (is_org_admin(membership_org(membership_id)));

-- shifts
create policy shift_read   on shifts for select using (is_org_member(org_id));
create policy shift_manage on shifts for all
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));

-- shift_assignments
create policy shift_assign_read on shift_assignments for select
  using (owns_membership(membership_id) or is_org_admin(membership_org(membership_id)));
create policy shift_assign_manage on shift_assignments for all
  using (is_org_admin(membership_org(membership_id)))
  with check (is_org_admin(membership_org(membership_id)));

-- face_enrolments: admins enrol and remove; staff may see only their own row.
-- Matching runs server-side with the service role, never from the phone.
create policy face_read on face_enrolments for select
  using (owns_membership(membership_id) or is_org_admin(membership_org(membership_id)));
create policy face_manage on face_enrolments for all
  using (is_org_admin(membership_org(membership_id)))
  with check (is_org_admin(membership_org(membership_id)));

-- punches: no insert policy on purpose — rows are created only through
-- clock_punch(). Staff read their own; admins read all and may change
-- status (approve / reject a flagged punch). No deletes: append-only.
create policy punch_read on punches for select
  using (owns_membership(membership_id) or is_org_admin(org_id));
create policy punch_review on punches for update
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));

-- attendance_days: written by the roll-up job (service role), read by app
create policy day_read on attendance_days for select
  using (owns_membership(membership_id) or is_org_admin(org_id));

-- leave_requests
create policy leave_insert_own on leave_requests for insert
  with check (owns_membership(membership_id) and org_id = membership_org(membership_id));
create policy leave_read on leave_requests for select
  using (owns_membership(membership_id) or is_org_admin(org_id));
create policy leave_decide on leave_requests for update
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));

-- push_tokens: your own devices only
create policy push_own on push_tokens for all
  using (user_id = current_user_id()) with check (user_id = current_user_id());

-- ---------------------------------------------------------------------
-- Grants: the API server runs every user request as the restricted role
-- "app_user" (see server/src/db/pool.ts). The policies above still decide
-- which rows each user can touch.
-- Only the 12 attendance tables are granted. The login tables ("user",
-- "session", "account", "verification") hold password hashes and session
-- tokens, so app_user gets no access to them at all.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select from pg_roles where rolname = 'app_user') then
    create role app_user nologin;
  end if;
end;
$$;

-- lets the server's login role switch into app_user with SET LOCAL ROLE
grant app_user to current_user;

grant usage on schema public to app_user;
grant select, insert, update, delete on
  organisations, profiles, memberships, sites, site_assignments, shifts,
  shift_assignments, face_enrolments, punches, attendance_days,
  leave_requests, push_tokens
to app_user;
