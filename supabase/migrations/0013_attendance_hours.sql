-- =====================================================================
-- 0013: Attendance hours, pay-period review, and approved-hours handoff.
-- =====================================================================
-- Safe on top of 0001-0012. Re-runnable. Do not modify earlier migrations.
-- Do not apply this to production from the app repo. Rosenex reviews it
-- and runs it on staging first.
--
-- QuickBooks Online Payroll stays the payroll system of record. Nothing
-- here calculates wages, rates, taxes, net pay, or dollar labor cost.
-- Hours only, including California overtime hours.
--
-- Punches stay in time_entries. Corrections still void and replace.
-- New tables are additive, RLS is enabled, and existing punch RLS is
-- not weakened.
--
-- Pay-period frequency is not hardcoded. Periods come from stored
-- pay_periods rows and from dates already on payroll_import_batches.
-- =====================================================================

-- ---------- Paid hours for one punch (same deduction as week_hours) ----------
create or replace function public.punch_unpaid_minutes(p_entry public.time_entries)
returns integer
language sql stable set search_path = public as $$
  select greatest(
    coalesce(p_entry.break_minutes, 0),
    coalesce(p_entry.meal_minutes, 0),
    coalesce((
      select round(sum(extract(epoch from (coalesce(b.ended_at, now()) - b.started_at)) / 60.0))::int
      from public.break_entries b
      where b.time_entry_id = p_entry.id and b.kind = 'Meal'
    ), 0)
  )
$$;

create or replace function public.punch_paid_hours(p_entry public.time_entries, p_now timestamptz default now())
returns numeric
language sql stable set search_path = public as $$
  select round(greatest(0,
    extract(epoch from (coalesce(p_entry.clock_out, p_now) - p_entry.clock_in)) / 3600.0
    - public.punch_unpaid_minutes(p_entry) / 60.0
  ), 4)
$$;

-- ---------- Daily attendance, one row per effective punch ----------
create or replace function public.attendance_daily(p_from date, p_to date)
returns table (
  entry_id uuid,
  user_id uuid,
  work_date date,
  clock_in timestamptz,
  clock_out timestamptz,
  break_minutes integer,
  meal_minutes integer,
  unpaid_minutes integer,
  paid_hours numeric,
  meal_status text,
  meal_premium boolean,
  meal_premium_reason text,
  job_id uuid,
  job_name text,
  job_no text,
  job_location text,
  source text,
  note text,
  open_shift boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 62 then
    raise exception 'Choose a range of 62 days or less';
  end if;
  if not public.is_staff() then
    return;
  end if;
  return query
  select
    t.id,
    t.user_id,
    (t.clock_in at time zone 'America/Los_Angeles')::date,
    t.clock_in,
    t.clock_out,
    t.break_minutes,
    t.meal_minutes,
    public.punch_unpaid_minutes(t),
    public.punch_paid_hours(t),
    t.meal_status,
    t.meal_premium,
    t.meal_premium_reason,
    t.job_id,
    t.job_name,
    j.job_no,
    j.location,
    t.source,
    t.note,
    t.clock_out is null
  from public.time_entries t
  left join public.jobs j on j.id = t.job_id
  where t.voided_at is null
    and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to
    and (
      (t.user_id = auth.uid() and public.my_access() = 'staff')
      or public.can_review_user(t.user_id)
    )
  order by t.user_id, t.clock_in;
end $$;

-- ---------- California split for hours that fall inside a date range ----------
-- Daily OT uses each Pacific day in the range. Weekly 40-hour and 7th-day
-- rules use the workweek, counting only days that fall inside the range.
create or replace function public.period_hours(uid uuid, p_from date, p_to date)
returns table (
  paid_hours numeric,
  regular_hours numeric,
  overtime_hours numeric,
  double_hours numeric,
  open_shifts integer,
  meal_premiums integer
)
language plpgsql stable security definer set search_path = public as $$
declare
  d date;
  ws date;
  per_day numeric[];
  h numeric;
  i int;
  worked int;
  seventh boolean;
  reg numeric := 0;
  ot numeric := 0;
  dt numeric := 0;
  week_reg numeric;
  week_ot numeric;
  week_dt numeric;
  total numeric := 0;
  open_n int := 0;
  prem int := 0;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 62 then
    raise exception 'Choose a range of 62 days or less';
  end if;
  if not ((uid = auth.uid() and public.my_access() = 'staff') or public.can_review_user(uid)) then
    raise exception 'Not allowed';
  end if;

  select coalesce(sum(public.punch_paid_hours(t)), 0),
         coalesce(count(*) filter (where t.clock_out is null), 0)::int,
         coalesce(count(*) filter (where t.meal_premium), 0)::int
    into total, open_n, prem
  from public.time_entries t
  where t.user_id = uid and t.voided_at is null
    and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to;

  ws := public.pacific_week((p_from::timestamp at time zone 'America/Los_Angeles'));
  while ws <= p_to loop
    per_day := array[0,0,0,0,0,0,0]::numeric[];
    for i in 0..6 loop
      d := ws + i;
      if d between p_from and p_to then
        select coalesce(sum(public.punch_paid_hours(t)), 0) into h
        from public.time_entries t
        where t.user_id = uid and t.voided_at is null
          and (t.clock_in at time zone 'America/Los_Angeles')::date = d;
        per_day[i + 1] := h;
      end if;
    end loop;
    select count(*) into worked from unnest(per_day) x where x > 0;
    week_reg := 0; week_ot := 0; week_dt := 0;
    for i in 1..7 loop
      h := per_day[i];
      seventh := worked = 7 and i = 7;
      if seventh then
        week_ot := week_ot + least(h, 8);
        week_dt := week_dt + greatest(h - 8, 0);
      else
        week_reg := week_reg + least(h, 8);
        week_ot := week_ot + greatest(least(h, 12) - 8, 0);
        week_dt := week_dt + greatest(h - 12, 0);
      end if;
    end loop;
    reg := reg + least(week_reg, 40);
    ot := ot + week_ot + greatest(week_reg - 40, 0);
    dt := dt + week_dt;
    ws := ws + 7;
  end loop;

  paid_hours := round(total, 2);
  regular_hours := round(reg, 2);
  overtime_hours := round(ot, 2);
  double_hours := round(dt, 2);
  open_shifts := open_n;
  meal_premiums := prem;
  return next;
end $$;

-- ---------- Read-only exception list ----------
create or replace function public.attendance_exceptions(p_from date, p_to date)
returns table (
  kind text,
  user_id uuid,
  work_date date,
  entry_id uuid,
  detail text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 62 then
    raise exception 'Choose a range of 62 days or less';
  end if;
  if not public.is_staff() then
    return;
  end if;

  return query
  -- Open shift left overnight or longer than 14 hours
  select 'Open shift'::text, t.user_id, (t.clock_in at time zone 'America/Los_Angeles')::date, t.id,
         'Still clocked in since ' || to_char(t.clock_in at time zone 'America/Los_Angeles', 'YYYY-MM-DD HH24:MI')
  from public.time_entries t
  where t.voided_at is null and t.clock_out is null
    and t.clock_in < now() - interval '14 hours'
    and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to
    and ((t.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(t.user_id));

  return query
  select 'Missing clock-out'::text, t.user_id, (t.clock_in at time zone 'America/Los_Angeles')::date, t.id,
         'No clock-out on a previous day'
  from public.time_entries t
  where t.voided_at is null and t.clock_out is null
    and (t.clock_in at time zone 'America/Los_Angeles')::date < (now() at time zone 'America/Los_Angeles')::date
    and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to
    and ((t.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(t.user_id));

  return query
  select 'Long shift'::text, t.user_id, (t.clock_in at time zone 'America/Los_Angeles')::date, t.id,
         'Shift longer than 14 hours'
  from public.time_entries t
  where t.voided_at is null and t.clock_out is not null
    and t.clock_out - t.clock_in > interval '14 hours'
    and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to
    and ((t.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(t.user_id));

  return query
  select 'Unconfirmed meal'::text, t.user_id, (t.clock_in at time zone 'America/Los_Angeles')::date, t.id,
         'Meal not confirmed'
  from public.time_entries t
  where t.voided_at is null and t.clock_out is not null
    and t.meal_status = 'Unconfirmed'
    and extract(epoch from (t.clock_out - t.clock_in)) / 3600.0 > 5
    and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to
    and ((t.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(t.user_id));

  return query
  select 'Meal premium'::text, t.user_id, (t.clock_in at time zone 'America/Los_Angeles')::date, t.id,
         coalesce(t.meal_premium_reason, 'Meal premium flagged')
  from public.time_entries t
  where t.voided_at is null and t.meal_premium
    and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to
    and ((t.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(t.user_id));

  return query
  select 'Offline punch'::text, t.user_id, (t.clock_in at time zone 'America/Los_Angeles')::date, t.id,
         'Recorded offline'
  from public.time_entries t
  where t.voided_at is null and t.source = 'Offline'
    and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to
    and ((t.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(t.user_id));

  return query
  select 'Pending correction'::text, c.user_id, coalesce((c.requested_clock_in at time zone 'America/Los_Angeles')::date, (c.created_at at time zone 'America/Los_Angeles')::date),
         c.time_entry_id, c.kind || ': ' || c.reason
  from public.time_corrections c
  where c.status = 'Pending'
    and (c.created_at at time zone 'America/Los_Angeles')::date between p_from - 14 and p_to
    and ((c.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(c.user_id));

  return query
  select 'Scheduled, no punch'::text, s.user_id, s.work_date, null::uuid,
         'Published schedule with no punch'
  from public.schedules s
  where s.published_at is not null
    and s.work_date between p_from and p_to
    and s.work_date < (now() at time zone 'America/Los_Angeles')::date
    and not exists (
      select 1 from public.time_entries t
      where t.user_id = s.user_id and t.voided_at is null
        and (t.clock_in at time zone 'America/Los_Angeles')::date = s.work_date
    )
    and ((s.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(s.user_id));

  return query
  select 'Overlapping punches'::text, a.user_id, (a.clock_in at time zone 'America/Los_Angeles')::date, a.id,
         'Overlaps another punch'
  from public.time_entries a
  join public.time_entries b
    on a.user_id = b.user_id and a.id < b.id
   and a.voided_at is null and b.voided_at is null
   and a.clock_in < coalesce(b.clock_out, now())
   and b.clock_in < coalesce(a.clock_out, now())
  where (a.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to
    and ((a.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(a.user_id));
end $$;

-- ---------- Pay periods: stored rows plus dates already on payroll batches ----------
create table if not exists public.pay_periods (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  pay_date date,
  status text not null default 'Open' check (status in ('Open','In review','Approved','Handed off')),
  source text not null default 'Manual' check (source in ('Manual','Payroll batch')),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (period_end >= period_start),
  unique (period_start, period_end)
);
alter table public.pay_periods enable row level security;
drop policy if exists "staff read periods" on public.pay_periods;
create policy "staff read periods" on public.pay_periods for select using (public.is_staff());
drop policy if exists "payroll officers write periods" on public.pay_periods;
create policy "payroll officers write periods" on public.pay_periods for all
  using (public.is_payroll_officer()) with check (public.is_payroll_officer());

create table if not exists public.pay_period_reviews (
  id uuid primary key default gen_random_uuid(),
  pay_period_id uuid references public.pay_periods on delete restrict,
  period_start date not null,
  period_end date not null,
  status text not null default 'Draft' check (status in ('Draft','In review','Approved','Handed off')),
  prepared_by uuid references public.profiles on delete set null,
  reviewed_by uuid references public.profiles on delete set null,
  approved_by uuid references public.profiles on delete set null,
  approved_at timestamptz,
  export_sha256 text,
  snapshot jsonb,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (period_start, period_end)
);
alter table public.pay_period_reviews enable row level security;
drop policy if exists "payroll officers read reviews" on public.pay_period_reviews;
create policy "payroll officers read reviews" on public.pay_period_reviews for select
  using (public.is_payroll_officer() or public.has_role(array['project_manager','finance','executive','admin']));
-- Writes go through the functions below.

create table if not exists public.attendance_review_findings (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  user_id uuid references public.profiles on delete cascade,
  time_entry_id uuid references public.time_entries on delete set null,
  severity text not null check (severity in ('Info','Warning','High')),
  finding text not null check (length(finding) between 3 and 2000),
  suggested_action text,
  status text not null default 'Open' check (status in ('Open','Resolved','Superseded')),
  resolved_by uuid references public.profiles on delete set null,
  resolved_at timestamptz,
  resolve_note text,
  created_at timestamptz not null default now()
);
create index if not exists attendance_findings_period on public.attendance_review_findings (period_start, period_end, status);
alter table public.attendance_review_findings enable row level security;
drop policy if exists "reviewer read findings" on public.attendance_review_findings;
create policy "reviewer read findings" on public.attendance_review_findings for select
  using (
    public.is_payroll_officer()
    or (user_id is not null and public.can_review_user(user_id))
    or (user_id is null and public.has_role(array['project_manager','finance','executive','admin']))
  );
-- Inserts and status changes go through the functions below.

create or replace function public.list_pay_period_choices()
returns table (period_start date, period_end date, pay_date date, source text, status text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then
    return;
  end if;
  return query
  select p.period_start, p.period_end, p.pay_date, p.source, p.status
  from public.pay_periods p
  union
  select b.pay_period_start, b.pay_period_end, max(b.pay_date), 'Payroll batch'::text, 'Open'::text
  from public.payroll_import_batches b
  where b.pay_period_start is not null and b.pay_period_end is not null
    and not exists (
      select 1 from public.pay_periods p
      where p.period_start = b.pay_period_start and p.period_end = b.pay_period_end
    )
  group by b.pay_period_start, b.pay_period_end
  order by 1 desc;
end $$;

create or replace function public.ensure_pay_period(p_from date, p_to date, p_pay_date date default null)
returns public.pay_periods
language plpgsql security definer set search_path = public as $$
declare r public.pay_periods;
begin
  if not public.is_payroll_officer() then raise exception 'Two-factor payroll sign-in required'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Choose a valid period'; end if;
  insert into public.pay_periods (period_start, period_end, pay_date, source)
  values (p_from, p_to, p_pay_date, 'Manual')
  on conflict (period_start, period_end) do update
    set pay_date = coalesce(excluded.pay_date, public.pay_periods.pay_date)
  returning * into r;
  return r;
end $$;

-- Advisory hours review. Writes findings only. Never edits punches or approvals.
create or replace function public.run_attendance_review(p_from date, p_to date)
returns integer
language plpgsql security definer set search_path = public as $$
declare n int := 0; rec record; period public.pay_periods;
begin
  if not public.is_payroll_officer() then raise exception 'Two-factor payroll sign-in required'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 62 then
    raise exception 'Choose a range of 62 days or less';
  end if;
  period := public.ensure_pay_period(p_from, p_to, null);

  update public.attendance_review_findings
     set status = 'Superseded'
   where period_start = p_from and period_end = p_to and status = 'Open';

  for rec in select * from public.attendance_exceptions(p_from, p_to) loop
    insert into public.attendance_review_findings (period_start, period_end, user_id, time_entry_id, severity, finding, suggested_action)
    values (
      p_from, p_to, rec.user_id, rec.entry_id,
      case rec.kind
        when 'Open shift' then 'High'
        when 'Missing clock-out' then 'High'
        when 'Overlapping punches' then 'High'
        when 'Scheduled, no punch' then 'High'
        when 'Unconfirmed meal' then 'Warning'
        when 'Meal premium' then 'Warning'
        when 'Pending correction' then 'Warning'
        when 'Long shift' then 'Warning'
        else 'Info'
      end,
      rec.kind || ': ' || rec.detail,
      case rec.kind
        when 'Pending correction' then 'Review the correction on Crew time. Do not edit the punch in place.'
        when 'Meal premium' then 'Confirm the meal flag. Any premium pay is calculated in QuickBooks.'
        else 'Fix through a correction request if the punch is wrong. This review does not change punches.'
      end
    );
    n := n + 1;
  end loop;

  insert into public.attendance_review_findings (period_start, period_end, user_id, severity, finding, suggested_action)
  select p_from, p_to, p.id, 'Warning',
         'No QuickBooks employee ID on file for matching.',
         'Add the QuickBooks ID on the personnel file. This is for matching only.'
  from public.profiles p
  where p.role <> 'customer' and p.active and coalesce(p.access_state, 'staff') = 'staff'
    and p.qbo_employee_id is null
    and exists (
      select 1 from public.time_entries t
      where t.user_id = p.id and t.voided_at is null
        and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to
    );
  insert into public.attendance_review_findings (period_start, period_end, user_id, severity, finding, suggested_action)
  select p_from, p_to, t.user_id, 'Warning',
         'Timesheet for week of ' || t.week_start || ' is ' || t.status || '.',
         'Approve or send back the timesheet. Hours stay unapproved until then.'
  from public.timesheets t
  where t.week_start between public.pacific_week((p_from::timestamp at time zone 'America/Los_Angeles'))
                        and public.pacific_week((p_to::timestamp at time zone 'America/Los_Angeles'))
    and t.status not in ('Approved','Locked');

  insert into public.pay_period_reviews (pay_period_id, period_start, period_end, status, prepared_by, snapshot)
  values (period.id, p_from, p_to, 'In review', auth.uid(),
          jsonb_build_object('hours_only', true, 'reviewed_at', now(), 'finding_count',
            (select count(*) from public.attendance_review_findings f where f.period_start = p_from and f.period_end = p_to and f.status = 'Open')))
  on conflict (period_start, period_end) do update
    set status = case when public.pay_period_reviews.status = 'Approved' then public.pay_period_reviews.status else 'In review' end,
        prepared_by = auth.uid(),
        snapshot = excluded.snapshot,
        updated_at = now();

  update public.pay_periods set status = 'In review' where id = period.id and status = 'Open';
  return (select count(*) from public.attendance_review_findings f where f.period_start = p_from and f.period_end = p_to and f.status = 'Open');
end $$;

create or replace function public.resolve_attendance_finding(p_id uuid, p_note text default null)
returns public.attendance_review_findings
language plpgsql security definer set search_path = public as $$
declare f public.attendance_review_findings;
begin
  select * into f from public.attendance_review_findings where id = p_id for update;
  if not found then raise exception 'Finding not found'; end if;
  if not (public.is_payroll_officer() or (f.user_id is not null and public.can_review_user(f.user_id)
        and public.has_role(array['project_manager','executive','admin','finance']))) then
    raise exception 'Not allowed';
  end if;
  if f.user_id = auth.uid() then raise exception 'You cannot resolve a finding about your own hours'; end if;
  update public.attendance_review_findings
     set status = 'Resolved', resolved_by = auth.uid(), resolved_at = now(), resolve_note = left(p_note, 1000)
   where id = p_id returning * into f;
  return f;
end $$;

create or replace function public.approve_pay_period(p_from date, p_to date, p_sha256 text, p_note text default null)
returns public.pay_period_reviews
language plpgsql security definer set search_path = public as $$
declare r public.pay_period_reviews; open_n int;
begin
  if not public.is_payroll_officer() then raise exception 'Two-factor payroll sign-in required'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Choose a valid period'; end if;
  if coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' then raise exception 'Record the SHA-256 of the approved hours file'; end if;
  perform public.ensure_pay_period(p_from, p_to, null);
  select count(*) into open_n from public.attendance_review_findings
   where period_start = p_from and period_end = p_to and status = 'Open' and severity = 'High';
  if open_n > 0 then raise exception '% high-severity finding(s) still open', open_n; end if;
  insert into public.pay_period_reviews (period_start, period_end, status, approved_by, approved_at, export_sha256, note, reviewed_by)
  values (p_from, p_to, 'Approved', auth.uid(), now(), p_sha256, left(p_note, 1000), auth.uid())
  on conflict (period_start, period_end) do update
    set status = 'Approved', approved_by = auth.uid(), approved_at = now(),
        export_sha256 = excluded.export_sha256, note = excluded.note, reviewed_by = auth.uid(), updated_at = now()
  returning * into r;
  update public.pay_periods set status = 'Approved' where period_start = p_from and period_end = p_to;
  return r;
end $$;

-- Clock-out keeps the existing meal confirmation and can also store the
-- optional note and GPS already captured by the phone and the web clock.
drop function if exists public.clock_out_shift(text, timestamptz, timestamptz, boolean, text);
create or replace function public.clock_out_shift(p_meal_status text,
  p_meal_start timestamptz default null, p_meal_end timestamptz default null,
  p_rest_ok boolean default true, p_note text default null,
  p_out_lat double precision default null, p_out_lng double precision default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; extra int;
begin
  select * into e from public.time_entries where user_id = auth.uid() and clock_out is null and voided_at is null for update;
  if not found then raise exception 'You are not clocked in'; end if;
  extra := case when e.break_started is not null
    then greatest(0, round(extract(epoch from (now() - e.break_started)) / 60.0)::int) else 0 end;
  perform set_config('crew.trusted_punch', 'on', true);
  update public.time_entries set
    clock_out = now(),
    break_started = null,
    break_minutes = break_minutes + extra,
    note = coalesce(nullif(left(p_note, 1000), ''), note),
    out_lat = coalesce(p_out_lat, out_lat),
    out_lng = coalesce(p_out_lng, out_lng)
  where id = e.id;
  perform set_config('crew.trusted_punch', 'off', true);
  return public.confirm_meal(e.id, p_meal_status, p_meal_start, p_meal_end, p_rest_ok, p_note);
end $$;

revoke all on function public.punch_unpaid_minutes(public.time_entries) from public, anon;
revoke all on function public.punch_paid_hours(public.time_entries, timestamptz) from public, anon;
revoke all on function public.attendance_daily(date, date) from public, anon;
revoke all on function public.period_hours(uuid, date, date) from public, anon;
revoke all on function public.attendance_exceptions(date, date) from public, anon;
revoke all on function public.list_pay_period_choices() from public, anon;
revoke all on function public.ensure_pay_period(date, date, date) from public, anon;
revoke all on function public.run_attendance_review(date, date) from public, anon;
revoke all on function public.resolve_attendance_finding(uuid, text) from public, anon;
revoke all on function public.approve_pay_period(date, date, text, text) from public, anon;
revoke all on function public.clock_out_shift(text, timestamptz, timestamptz, boolean, text, double precision, double precision) from public, anon;

grant execute on function public.attendance_daily(date, date) to authenticated;
grant execute on function public.period_hours(uuid, date, date) to authenticated;
grant execute on function public.attendance_exceptions(date, date) to authenticated;
grant execute on function public.list_pay_period_choices() to authenticated;
grant execute on function public.ensure_pay_period(date, date, date) to authenticated;
grant execute on function public.run_attendance_review(date, date) to authenticated;
grant execute on function public.resolve_attendance_finding(uuid, text) to authenticated;
grant execute on function public.approve_pay_period(date, date, text, text) to authenticated;
grant execute on function public.clock_out_shift(text, timestamptz, timestamptz, boolean, text, double precision, double precision) to authenticated;

grant select on public.pay_periods to authenticated;
grant select on public.pay_period_reviews to authenticated;
grant select on public.attendance_review_findings to authenticated;
