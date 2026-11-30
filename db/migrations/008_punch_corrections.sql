-- =====================================================================
-- Correction requests ("I forgot to clock out").
--
-- A member asks for a punch to be added for a time they give. An admin or
-- manager decides. Only on approval does a punch come to exist, and it is
-- marked as a manual correction with the name of who approved it, so it can
-- always be told apart from a punch the phone made.
--
-- Additive only: one new type, one new table, one new function.
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'correction_status') then
    create type correction_status as enum ('pending', 'approved', 'rejected');
  end if;
end
$$;

create table if not exists punch_corrections (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organisations (id) on delete cascade,
  membership_id  uuid not null references memberships (id) on delete cascade,
  site_id        uuid not null references sites (id) on delete cascade,
  type           punch_type not null,
  -- The time the person says the punch should have been made.
  punched_at     timestamptz not null,
  reason         text not null,
  status         correction_status not null default 'pending',
  decided_by     uuid references memberships (id) on delete set null,
  decided_at     timestamptz,
  -- The punch created by an approval. Empty while pending or if rejected.
  punch_id       uuid references punches (id) on delete set null,
  created_at     timestamptz not null default now()
);

create index if not exists punch_corrections_org_status_idx on punch_corrections (org_id, status);
create index if not exists punch_corrections_member_idx on punch_corrections (membership_id, created_at desc);

alter table punch_corrections enable row level security;

-- A member sees their own requests; admins and managers see their organisation's.
drop policy if exists correction_read on punch_corrections;
create policy correction_read on punch_corrections for select
  using (owns_membership(membership_id) or is_org_admin(org_id));

-- A member can only ask for themselves, and a new request is always undecided.
drop policy if exists correction_insert_own on punch_corrections;
create policy correction_insert_own on punch_corrections for insert
  with check (
    owns_membership(membership_id)
    and org_id = membership_org(membership_id)
    and status = 'pending'
    and decided_by is null
    and punch_id is null
  );

-- No update or delete is granted: a decision is made only through
-- decide_correction below, so the rules in it cannot be skipped.
grant select, insert on punch_corrections to app_user;

-- ---------------------------------------------------------------------
-- decide_correction — approve or reject one request.
--
-- Who may decide is worked out here from the signed-in user, not taken as
-- an argument:
--   * an admin or manager of the same organisation,
--   * and a manager may not decide their own request (an admin may, because
--     there may be nobody above them; decided_by records that they did).
--
-- On approval a punch is added. It counts as accepted, uses the requested
-- time, sits at the site's centre (nobody measured a position), and carries
-- the reason "manual correction" and the approver in reviewed_by.
--
-- Errors: AT010 = no such pending request, AT011 = not allowed to decide it.
-- ---------------------------------------------------------------------
create or replace function decide_correction(p_correction uuid, p_approve boolean)
returns punch_corrections
language plpgsql security definer set search_path = public
as $$
declare
  v_request  punch_corrections;
  v_decider  memberships;
  v_site     sites;
  v_punch    uuid;
begin
  select * into v_request from punch_corrections where id = p_correction for update;
  if not found or v_request.status <> 'pending' then
    raise exception 'This request was not found or was already decided.' using errcode = 'AT010';
  end if;

  select * into v_decider
    from memberships
   where org_id = v_request.org_id
     and user_id = current_user_id()
     and status = 'active'
     and role in ('admin', 'manager');
  if not found or (v_decider.id = v_request.membership_id and v_decider.role <> 'admin') then
    raise exception 'You cannot decide this request.' using errcode = 'AT011';
  end if;

  if p_approve then
    select * into v_site from sites where id = v_request.site_id;
    insert into punches (
      org_id, membership_id, site_id, type, status, client_event_id,
      device_time, latitude, longitude, is_offline, flag_reason, reviewed_by, reviewed_at
    ) values (
      v_request.org_id, v_request.membership_id, v_request.site_id, v_request.type, 'accepted', v_request.id,
      -- is_offline makes punched_at use device_time, which is the requested time.
      v_request.punched_at, v_site.latitude, v_site.longitude, true, 'manual correction', v_decider.id, now()
    )
    returning id into v_punch;
  end if;

  update punch_corrections
     set status     = case when p_approve then 'approved' else 'rejected' end::correction_status,
         decided_by = v_decider.id,
         decided_at = now(),
         punch_id   = v_punch
   where id = p_correction
  returning * into v_request;

  return v_request;
end;
$$;
