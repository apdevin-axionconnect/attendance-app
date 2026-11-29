-- =====================================================================
-- Security audit fixes (database side).
--
--   1. A clock-in or clock-out with no selfie is flagged, so the face
--      check cannot be skipped by simply not sending a photo.
--   2. An offline punch that reaches the server long after the time the
--      phone claims is flagged, so a changed phone clock plus airplane
--      mode cannot produce an accepted, backdated punch.
--   3. Every review of a flagged punch records who decided and when.
--   4. The app role may change only the columns it has a reason to change.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 3. Audit trail for punch reviews.
-- ---------------------------------------------------------------------
alter table punches add column if not exists reviewed_by uuid references memberships (id);
alter table punches add column if not exists reviewed_at timestamptz;

-- ---------------------------------------------------------------------
-- 4. Column-level permissions.
--
-- Row-level security decides WHICH rows an admin may update. These grants
-- decide WHICH COLUMNS. Before this, an admin's database role could in
-- principle rewrite a punch's time or place; now it can only set the
-- review result. The same idea protects memberships.
-- ---------------------------------------------------------------------
revoke update on punches from app_user;
grant update (status, reviewed_by, reviewed_at) on punches to app_user;

revoke update on memberships from app_user;
grant update (role, status) on memberships to app_user;

-- ---------------------------------------------------------------------
-- 1 and 2. clock_punch with the two new flags. A punch is still never
-- dropped: anything suspicious is stored as "flagged" for an admin.
--
-- Reasons, in the order they are checked (the first that applies is kept):
--   mock location          the phone reported a fake-GPS app
--   outside geofence       further from the site centre than its radius
--   no selfie              a clock-in or clock-out arrived without a photo
--   device clock mismatch  online, but the phone's clock is over 5 minutes
--                          off; or offline with a time in the future
--   synced late            offline, and it reached the server more than
--                          15 minutes after the time the phone claims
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
-- Changing the invite code. A removed employee still knows the old code,
-- so an admin needs a way to make it useless. Only admins may do this.
-- ---------------------------------------------------------------------
create or replace function rotate_invite_code(p_org uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_code text;
begin
  if not exists (
    select 1 from memberships
     where org_id = p_org and user_id = current_user_id()
       and status = 'active' and role = 'admin'
  ) then
    raise exception 'only an admin can change the invite code' using errcode = '42501';
  end if;

  update organisations
     set invite_code = upper(substr(md5(gen_random_uuid()::text), 1, 8))
   where id = p_org
  returning invite_code into v_code;

  return v_code;
end;
$$;
