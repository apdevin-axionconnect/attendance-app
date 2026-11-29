-- =====================================================================
-- Exercise 7: roll-up of punches into one attendance_days row per member
-- per day.
--
-- This is the SQL port of the TypeScript policy engine in
-- mobile/src/lib/attendance-policy/. Both follow the same rules, and the
-- same example days are run through both (see the tests) so they cannot
-- drift apart.
--
-- All times are handled as "minutes since midnight of the work date" in
-- the organisation's timezone. A punch at 01:30 the next morning is
-- minute 1530, which is how an overnight shift stays on one work date.
--
-- The rules:
--   worked   = time between each clock-in and the next clock-out, minus breaks.
--              A missing clock-out counts up to the end of the shift
--              (and counts nothing if there is no shift).
--   late     = first clock-in is after shift start + grace minutes
--   overtime = minutes worked beyond the length of the shift
--   status   = first match of:
--                leave     no punches, and approved leave covers the date
--                absent    no punches
--                half_day  worked less than half the shift
--                late      (as above)
--                present   everything else
-- =====================================================================

-- Which punches belong to a work date? Those in the 24 hours starting
-- 4 hours before the shift starts. With no shift, the window is the
-- calendar day (as if the shift started at 04:00).
create or replace function work_day_start(p_date date, p_shift_start time, p_timezone text)
returns timestamptz
language sql immutable
as $$
  select ((p_date::timestamp + coalesce(p_shift_start, time '04:00') - interval '4 hours')
          at time zone p_timezone);
$$;

create or replace function rollup_attendance(
  p_date       date,
  p_org        uuid default null,   -- null = every organisation
  p_membership uuid default null    -- null = every active member
)
returns integer                      -- number of rows written
language plpgsql security definer set search_path = public
as $$
declare
  v_member      record;
  v_punch       record;
  v_shift_start integer;   -- minutes since midnight, null without a shift
  v_shift_end   integer;
  v_shift_len   integer;
  v_minute      integer;
  v_open_in     integer;   -- minute of a clock-in that has no clock-out yet
  v_open_break  integer;
  v_worked      integer;
  v_breaks      integer;
  v_first_in    timestamptz;
  v_last_out    timestamptz;
  v_site        uuid;
  v_overtime    integer;
  v_on_leave    boolean;
  v_status      day_status;
  v_rows        integer := 0;
begin
  for v_member in
    select m.id as membership_id, m.org_id, o.timezone,
           s.start_time, s.end_time, s.grace_minutes
      from memberships m
      join organisations o on o.id = m.org_id
      -- the shift the member was on at p_date, if any
      left join lateral (
        select sh.start_time, sh.end_time, sh.grace_minutes
          from shift_assignments sa
          join shifts sh on sh.id = sa.shift_id
         where sa.membership_id = m.id
           and sa.effective_from <= p_date
           and (sa.effective_to is null or sa.effective_to >= p_date)
         order by sa.effective_from desc
         limit 1
      ) s on true
     where m.status = 'active'
       -- nobody is absent on a day before they joined the organisation
       and (m.joined_at at time zone o.timezone)::date <= p_date
       and (p_org is null or m.org_id = p_org)
       and (p_membership is null or m.id = p_membership)
  loop
    -- Shift times as minutes. An end at or before the start means overnight.
    if v_member.start_time is null then
      v_shift_start := null; v_shift_end := null; v_shift_len := null;
    else
      v_shift_start := extract(epoch from v_member.start_time)::integer / 60;
      v_shift_end   := extract(epoch from v_member.end_time)::integer / 60;
      if v_shift_end <= v_shift_start then
        v_shift_end := v_shift_end + 1440;
      end if;
      v_shift_len := v_shift_end - v_shift_start;
    end if;

    v_open_in := null; v_open_break := null;
    v_worked := 0; v_breaks := 0;
    v_first_in := null; v_last_out := null; v_site := null;

    -- Walk through the day's punches in order. Rejected punches do not count.
    for v_punch in
      select type, punched_at, site_id
        from punches
       where membership_id = v_member.membership_id
         and status <> 'rejected'
         and punched_at >= work_day_start(p_date, v_member.start_time, v_member.timezone)
         and punched_at <  work_day_start(p_date, v_member.start_time, v_member.timezone) + interval '24 hours'
       order by punched_at
    loop
      v_minute := floor(extract(epoch from
                    (v_punch.punched_at at time zone v_member.timezone) - p_date::timestamp) / 60);

      if v_punch.type = 'in' and v_open_in is null then
        v_open_in := v_minute;
        if v_first_in is null then
          v_first_in := v_punch.punched_at;
          v_site := v_punch.site_id;
        end if;

      elsif v_punch.type = 'break_start' and v_open_in is not null and v_open_break is null then
        v_open_break := v_minute;

      elsif v_punch.type = 'break_end' and v_open_break is not null then
        v_breaks := v_breaks + (v_minute - v_open_break);
        v_open_break := null;

      elsif v_punch.type = 'out' and v_open_in is not null then
        if v_open_break is not null then          -- clocked out during a break
          v_breaks := v_breaks + (v_minute - v_open_break);
          v_open_break := null;
        end if;
        v_worked := v_worked + (v_minute - v_open_in);
        v_open_in := null;
        v_last_out := v_punch.punched_at;
      end if;
    end loop;

    -- Missing clock-out: count up to the end of the shift, if there is one.
    if v_open_in is not null and v_shift_end is not null and v_shift_end > v_open_in then
      if v_open_break is not null and v_shift_end > v_open_break then
        v_breaks := v_breaks + (v_shift_end - v_open_break);
      end if;
      v_worked := v_worked + (v_shift_end - v_open_in);
    end if;

    v_worked := greatest(0, v_worked - v_breaks);
    v_overtime := case when v_shift_len is null then 0 else greatest(0, v_worked - v_shift_len) end;

    v_on_leave := exists (
      select 1 from leave_requests l
       where l.membership_id = v_member.membership_id
         and l.status = 'approved'
         and p_date between l.start_date and l.end_date
    );

    -- The status rules, in order. The first one that matches wins.
    if v_first_in is null and v_on_leave then
      v_status := 'leave';
    elsif v_first_in is null then
      v_status := 'absent';
    elsif v_shift_len is not null and v_worked * 2 < v_shift_len then
      v_status := 'half_day';
    elsif v_shift_start is not null
          and floor(extract(epoch from (v_first_in at time zone v_member.timezone) - p_date::timestamp) / 60)
              > v_shift_start + v_member.grace_minutes then
      v_status := 'late';
    else
      v_status := 'present';
    end if;

    -- Upsert: running the roll-up again for the same date rewrites the
    -- same row, so the job is safe to repeat.
    insert into attendance_days (membership_id, work_date, org_id, site_id, first_in, last_out,
                                 worked_minutes, overtime_minutes, status, updated_at)
    values (v_member.membership_id, p_date, v_member.org_id, v_site, v_first_in, v_last_out,
            v_worked, v_overtime, v_status, now())
    on conflict (membership_id, work_date) do update
      set site_id = excluded.site_id,
          first_in = excluded.first_in,
          last_out = excluded.last_out,
          worked_minutes = excluded.worked_minutes,
          overtime_minutes = excluded.overtime_minutes,
          status = excluded.status,
          updated_at = now();

    v_rows := v_rows + 1;
  end loop;

  return v_rows;
end;
$$;

-- ---------------------------------------------------------------------
-- The scheduled job calls this. For every organisation it rolls up
-- yesterday (in that organisation's own timezone), and also any of the
-- six days before that which have no rows yet. That second part is the
-- catch-up for nights when the job did not run.
-- ---------------------------------------------------------------------
create or replace function rollup_recent_days()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_org   record;
  v_date  date;
  v_today date;
  v_rows  integer := 0;
begin
  for v_org in select id, timezone from organisations loop
    v_today := (now() at time zone v_org.timezone)::date;

    for v_date in select generate_series(v_today - 7, v_today - 1, interval '1 day')::date loop
      if v_date = v_today - 1
         or not exists (select 1 from attendance_days where org_id = v_org.id and work_date = v_date) then
        v_rows := v_rows + rollup_attendance(v_date, v_org.id);
      end if;
    end loop;
  end loop;

  return v_rows;
end;
$$;

-- Only the server (as the database owner) runs the roll-up. A signed-in
-- user must not be able to trigger it for another organisation.
revoke all on function rollup_attendance(date, uuid, uuid) from public;
revoke all on function rollup_recent_days() from public;
