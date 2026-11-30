-- =====================================================================
-- One phone per person.
--
-- Sharing a login is the simplest way to clock in for a friend. Each
-- installed copy of the app now sends an id of its own with every punch.
-- The first phone a member punches from becomes "their" phone; a punch from
-- any other phone is flagged "different phone" for an admin to look at.
-- When someone really does get a new phone, an admin resets it and the next
-- phone they punch from becomes theirs.
--
-- Nothing is refused: a flagged punch is still saved, as everywhere else in
-- this system, so a person is never locked out by a broken or replaced phone.
--
-- clock_punch below is the function from 007_security_hardening.sql with
-- one new optional argument and the device lines. The old version is
-- dropped first: keeping both would leave two functions that fit the same
-- call, and every clock-in would fail as "ambiguous".
-- =====================================================================

alter table memberships add column if not exists device_id text;
alter table punches     add column if not exists device_id text;

drop function if exists clock_punch(
  uuid, uuid, punch_type, uuid, timestamptz, double precision, double precision, real, boolean, boolean, text
);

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
  p_selfie_path     text    default null,
  p_device_id       text    default null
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
  v_bound_device text;
  -- positive = the phone's time is behind the server's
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
  elsif p_type in ('in', 'out') and p_selfie_path is null then
    v_status := 'flagged'; v_reason := 'no selfie';
  elsif (not p_is_offline and abs(extract(epoch from v_clock_skew)) > 300)
     or (p_is_offline and v_clock_skew < interval '-5 minutes') then
    v_status := 'flagged'; v_reason := 'device clock mismatch';
  elsif p_is_offline and v_clock_skew > interval '15 minutes' then
    v_status := 'flagged'; v_reason := 'synced late';
  end if;

  -- The phone. The first phone a member punches from becomes theirs. A punch
  -- from any other phone is flagged, unless it is already flagged for
  -- something else. An older app that sends no device id is left alone.
  if p_device_id is not null then
    select device_id into v_bound_device from memberships where id = p_membership for update;
    if v_bound_device is null then
      update memberships set device_id = p_device_id where id = p_membership;
    elsif v_bound_device <> p_device_id and v_status = 'accepted' then
      v_status := 'flagged'; v_reason := 'different phone';
    end if;
  end if;

  insert into punches (org_id, membership_id, site_id, type, status, client_event_id,
                       device_time, latitude, longitude, accuracy_m, distance_m,
                       is_mock_location, is_offline, selfie_path, flag_reason, device_id)
  values (v_site.org_id, p_membership, p_site, p_type, v_status, p_client_event_id,
          p_device_time, p_latitude, p_longitude, p_accuracy_m, v_dist,
          p_is_mock, p_is_offline, p_selfie_path, v_reason, p_device_id)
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
-- reset_member_device: forget a member's phone, so the next one they punch
-- from becomes theirs. Only an admin or manager of that member's
-- organisation may do it. Returns false when the caller may not.
-- ---------------------------------------------------------------------
create or replace function reset_member_device(p_membership uuid)
returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  if not is_org_admin(membership_org(p_membership)) then
    return false;
  end if;
  update memberships set device_id = null where id = p_membership;
  return true;
end;
$$;
