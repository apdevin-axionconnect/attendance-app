-- =====================================================================
-- Contractor agencies.
--
-- Many sites are staffed partly by people an outside agency supplies. An
-- organisation can now list its contractors, say which contractor each of
-- those people comes from, cap how many people a contractor may have on
-- its books here (headcount limit), and see reports per contractor.
--
-- A member with no contractor is the organisation's own employee, as
-- everyone was before this migration.
--
-- Additive only: one new table, one new column, one new function.
-- =====================================================================

create table if not exists contractors (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references organisations (id) on delete cascade,
  name             text not null,
  -- The most active people this contractor may have here. Empty = no limit.
  headcount_limit  integer check (headcount_limit > 0),
  created_at       timestamptz not null default now(),
  unique (org_id, name)
);

alter table memberships
  add column if not exists contractor_id uuid references contractors (id) on delete set null;

create index if not exists memberships_contractor_idx on memberships (contractor_id);

alter table contractors enable row level security;

-- Contractors are a management matter: only admins and managers of the
-- organisation see or change them.
drop policy if exists contractor_manage on contractors;
create policy contractor_manage on contractors for all
  using (is_org_admin(org_id)) with check (is_org_admin(org_id));

grant select, insert, update, delete on contractors to app_user;

-- ---------------------------------------------------------------------
-- set_member_contractor: say which contractor a member comes from, or
-- (with p_contractor null) that they are the organisation's own employee.
--
-- The app's database role may only change a member's role and status
-- (see 007_security_hardening.sql), so this goes through a function that
-- checks three things itself:
--   * the caller is an admin or manager of the member's organisation,
--   * the contractor belongs to that same organisation,
--   * the contractor is not already at its headcount limit.
--
-- Errors: AT020 = not allowed or not found, AT021 = headcount limit reached.
-- ---------------------------------------------------------------------
create or replace function set_member_contractor(p_membership uuid, p_contractor uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_org         uuid := membership_org(p_membership);
  v_contractor  contractors;
  v_headcount   integer;
begin
  if v_org is null or not is_org_admin(v_org) then
    raise exception 'Member not found.' using errcode = 'AT020';
  end if;

  if p_contractor is not null then
    -- Locked, so two admins adding people at the same moment cannot both squeeze past the limit.
    select * into v_contractor from contractors where id = p_contractor and org_id = v_org for update;
    if not found then
      raise exception 'Contractor not found.' using errcode = 'AT020';
    end if;

    select count(*) into v_headcount
      from memberships
     where contractor_id = p_contractor and status = 'active' and id <> p_membership;
    if v_contractor.headcount_limit is not null and v_headcount >= v_contractor.headcount_limit then
      raise exception 'This contractor is at its headcount limit.' using errcode = 'AT021';
    end if;
  end if;

  update memberships set contractor_id = p_contractor where id = p_membership;
end;
$$;
