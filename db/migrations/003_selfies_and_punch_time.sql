-- =====================================================================
-- Exercise 4 and 5: selfie storage, and one trusted time per punch.
-- =====================================================================

-- ---------------------------------------------------------------------
-- selfies — private storage for clock-in photos.
--
-- The exercise sheet uses a Supabase storage bucket. Neon is a database
-- only, so the compressed photo (about 50 KB) is kept in a table instead.
-- The path keeps the bucket layout: org_id/membership_id/client_event_id.jpg
--
-- shortcut: photos in Postgres are fine for a pilot; move them to object
-- storage (S3 or similar) when the table grows past a few gigabytes.
-- ---------------------------------------------------------------------
create table if not exists selfies (
  path            text primary key,
  org_id          uuid not null references organisations (id) on delete cascade,
  membership_id   uuid not null references memberships (id) on delete cascade,
  client_event_id uuid not null,
  content         bytea not null,
  created_at      timestamptz not null default now()
);

alter table selfies enable row level security;

-- Staff upload only into their own folder; admins read their organisation's.
-- No update or delete policy: a selfie can never be swapped afterwards.
drop policy if exists selfie_insert_own on selfies;
create policy selfie_insert_own on selfies for insert
  with check (owns_membership(membership_id) and org_id = membership_org(membership_id));

drop policy if exists selfie_read on selfies;
create policy selfie_read on selfies for select
  using (owns_membership(membership_id) or is_org_admin(org_id));

grant select, insert on selfies to app_user;

-- ---------------------------------------------------------------------
-- punched_at — the one time the rest of the system uses for a punch.
--   online punch : server_time (the phone's clock is not trusted)
--   offline punch: device_time (the server was not there to see it)
-- ---------------------------------------------------------------------
alter table punches
  add column if not exists punched_at timestamptz
  generated always as (case when is_offline then device_time else server_time end) stored;

create index if not exists punches_member_punched_idx on punches (membership_id, punched_at);

-- ---------------------------------------------------------------------
-- clock_punch, extended to notice a phone whose clock was changed.
--   online : the phone's time must be within 5 minutes of the server's
--   offline: the phone's time cannot be in the future
-- Everything else is unchanged from db/schema.sql.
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
  v_clock_skew interval := now() - p_device_time;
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
  elsif (not p_is_offline and abs(extract(epoch from v_clock_skew)) > 300)
     or (p_is_offline and v_clock_skew < interval '-5 minutes') then
    v_status := 'flagged'; v_reason := 'device clock mismatch';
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
