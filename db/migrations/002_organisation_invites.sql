-- =====================================================================
-- Exercise 2: staff join an organisation with an invite code.
--
-- Every statement here is safe to run more than once, because
-- `npm run db:setup` re-runs all migration files each time.
-- =====================================================================

-- Each organisation gets a short code its admin shares with staff.
-- The default fills the code for new organisations and for existing rows.
alter table organisations
  add column if not exists invite_code text not null unique
  default upper(substr(md5(gen_random_uuid()::text), 1, 8));

-- ---------------------------------------------------------------------
-- RPC: join an organisation as staff, using its invite code.
-- Modelled on create_organisation. SECURITY DEFINER is needed because
-- the caller is not a member yet, so the row-level security policies
-- would hide the organisation from them.
--
-- Error codes read by the API server (server/src/routes/organisations.ts):
--   AT001  no organisation has this code
--   AT002  the caller was removed from this organisation
-- ---------------------------------------------------------------------
create or replace function join_organisation(p_code text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_org    uuid;
  v_status member_status;
begin
  if current_user_id() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select id into v_org from organisations where invite_code = upper(trim(p_code));
  if not found then
    raise exception 'invalid invite code' using errcode = 'AT001';
  end if;

  select status into v_status from memberships
  where org_id = v_org and user_id = current_user_id();

  if v_status = 'removed' then
    raise exception 'removed from this organisation' using errcode = 'AT002';
  end if;

  -- Joining twice is harmless: the existing membership is kept as it is.
  insert into memberships (org_id, user_id, role)
  values (v_org, current_user_id(), 'staff')
  on conflict (org_id, user_id) do nothing;

  return v_org;
end;
$$;
