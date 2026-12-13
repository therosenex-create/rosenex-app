-- =====================================================================
-- Rosenex Crew: database foundation
-- =====================================================================
-- Applied to production Dec 11 2026 (Supabase SQL editor) with Rosenex's
-- approval, after Rosenex approved the four rule changes: PMs see only their
-- projects' people, punches are never deleted, California 7th-day overtime,
-- and meals are deducted only after the employee confirms them.
-- Verified live with supabase/tests/0007_crew_foundation_test.sql (45 checks,
-- rolled back). The file is re-runnable.
--
-- Builds on migrations 0001-0006, which are live. Rules this file follows:
--   * Nothing existing is dropped, renamed or rewritten. Existing tables gain
--     columns; existing data keeps working.
--   * Requested names that already exist under another name get a view
--     (employees -> profiles, projects -> jobs, project_assignments ->
--     project_members, audit_logs -> audit_log, company_announcements ->
--     announcements). One source of truth, no copies.
--   * An employee's original punch is never changed in place. Corrections
--     create a new punch that points at the one it replaces; the original is
--     marked voided and stays readable.
--   * No SSNs, bank numbers or pay amounts in ordinary columns. Payroll
--     documents are PDFs in the private payroll-docs bucket.
--   * Every table has row-level security. Privileged payroll actions also
--     require a two-factor (aal2) session.
-- Validated: applied on a local PostgreSQL 16 replica after 0001-0006, with
-- the role tests in supabase/tests/0007_crew_foundation_test.sql.
-- =====================================================================

-- ---------- Helpers ----------
-- True when the current session passed two-factor sign-in (Supabase MFA).
create or replace function public.is_aal2() returns boolean
language sql stable as $$ select coalesce(auth.jwt()->>'aal', '') = 'aal2' $$;

-- Finance and admin actions on payroll documents need two-factor.
create or replace function public.is_payroll_officer() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(array['finance','executive','admin']) and public.is_aal2()
$$;

-- Can the current user review this employee's time? Admin/executive and
-- finance: everyone. Project manager: people on a project they manage.
create or replace function public.can_review_user(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(array['finance','executive','admin'])
      or (public.has_role(array['project_manager']) and exists (
            select 1 from public.project_members m
            join public.jobs j on j.id = m.project_id
            where m.user_id = uid and auth.uid() in (j.pm_id, j.super_id)))
$$;

-- ---------- employees (profiles) ----------
alter table public.profiles
  add column if not exists employee_no text,
  add column if not exists pay_type text check (pay_type in ('Hourly','Salary')),
  add column if not exists employment_status text not null default 'Active'
    check (employment_status in ('Active','On leave','Terminated')),
  add column if not exists terminated_on date,
  add column if not exists qbo_employee_id text,          -- QuickBooks Employee.Id, for matching only
  add column if not exists location_consent_at timestamptz,
  add column if not exists deactivated_at timestamptz;
create unique index if not exists profiles_employee_no on public.profiles (employee_no) where employee_no is not null;
create unique index if not exists profiles_qbo_employee on public.profiles (qbo_employee_id) where qbo_employee_id is not null;

-- Only admins change HR fields (extends the existing guard's intent).
create or replace function public.guard_profile_crew_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and (
       new.employee_no is distinct from old.employee_no or new.pay_type is distinct from old.pay_type or
       new.employment_status is distinct from old.employment_status or new.terminated_on is distinct from old.terminated_on or
       new.qbo_employee_id is distinct from old.qbo_employee_id or new.deactivated_at is distinct from old.deactivated_at) then
    raise exception 'Only an administrator can change this';
  end if;
  return new;
end $$;
drop trigger if exists profiles_crew_guard on public.profiles;
create trigger profiles_crew_guard before update on public.profiles
  for each row execute function public.guard_profile_crew_fields();

create or replace view public.employees with (security_invoker = true) as
  select id, employee_no, full_name, email, phone, role, title, trade, pay_type,
         employment_status, hire_date, terminated_on, active, deactivated_at, created_at
  from public.profiles where role <> 'customer';

-- user_roles: Rosenex uses one role per person (profiles.role), which every
-- existing security rule reads. This view exposes it under the requested name.
create or replace view public.user_roles with (security_invoker = true) as
  select id as user_id, role, active from public.profiles where role <> 'customer';

create or replace view public.projects with (security_invoker = true) as select * from public.jobs;
create or replace view public.project_assignments with (security_invoker = true) as select * from public.project_members;
create or replace view public.audit_logs with (security_invoker = true) as select * from public.audit_log;
create or replace view public.company_announcements with (security_invoker = true) as select * from public.announcements;

-- ---------- schedules ----------
create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  project_id uuid references public.jobs on delete set null,
  work_date date not null,
  start_time time not null,
  end_time time not null,
  notes text check (length(notes) <= 2000),
  published_at timestamptz,                       -- employees see published shifts only
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time),
  unique (user_id, work_date, start_time)
);
create index if not exists schedules_by_date on public.schedules (work_date, project_id);
alter table public.schedules enable row level security;
drop policy if exists "own published or reviewer" on public.schedules;
create policy "own published or reviewer" on public.schedules for select
  using ((user_id = auth.uid() and published_at is not null) or public.can_review_user(user_id));
drop policy if exists "managers write" on public.schedules;
create policy "managers write" on public.schedules for all
  using (public.is_admin() or (project_id is not null and public.can_manage_project(project_id)))
  with check (public.is_admin() or (project_id is not null and public.can_manage_project(project_id)));

-- ---------- time_entries: offline sync, location, voiding ----------
alter table public.time_entries
  add column if not exists client_id uuid,                        -- generated on the phone; makes offline sync idempotent
  add column if not exists source text not null default 'App'
    check (source in ('App','Offline','Admin','Correction','Web')),
  add column if not exists device_clock_in timestamptz,          -- phone time, recorded for offline punches
  add column if not exists device_clock_out timestamptz,
  add column if not exists in_accuracy_m numeric, add column if not exists out_accuracy_m numeric,
  -- Meal period, confirmed by the employee at clock-out (default 12:00-12:30)
  add column if not exists meal_status text not null default 'Unconfirmed'
    check (meal_status in ('Unconfirmed','Taken as scheduled','Taken at another time','Not taken','Not required')),
  add column if not exists meal_start timestamptz,
  add column if not exists meal_end timestamptz,
  add column if not exists meal_minutes integer not null default 0,   -- unpaid minutes deducted
  add column if not exists meal_premium boolean not null default false, -- Labor Code 226.7: one extra hour of pay owed
  add column if not exists meal_premium_reason text,
  add column if not exists rest_breaks_confirmed boolean,
  add column if not exists meal_note text,
  add column if not exists replaces_entry_id uuid references public.time_entries on delete restrict,
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by uuid references public.profiles on delete set null,
  add column if not exists void_reason text;
create unique index if not exists time_entries_client_id on public.time_entries (user_id, client_id) where client_id is not null;
create index if not exists time_entries_user_in on public.time_entries (user_id, clock_in desc);

-- Offline punches: the phone sends its own timestamps later. Accepted only
-- within 72 hours, never in the future, flagged Offline for the reviewer.
create or replace function public.record_offline_punch(
  p_client_id uuid, p_job_id uuid, p_clock_in timestamptz, p_clock_out timestamptz,
  p_in_lat double precision default null, p_in_lng double precision default null,
  p_out_lat double precision default null, p_out_lng double precision default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare e public.time_entries;
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  select * into e from public.time_entries where user_id = auth.uid() and client_id = p_client_id;
  if found then return e; end if;                                  -- already synced
  if p_clock_in > now() + interval '2 minutes' or (p_clock_out is not null and p_clock_out > now() + interval '2 minutes') then
    raise exception 'Punch time is in the future';
  end if;
  if p_clock_in < now() - interval '72 hours' then
    raise exception 'Offline punches older than 72 hours must be entered as a correction request';
  end if;
  if p_clock_out is not null and p_clock_out <= p_clock_in then raise exception 'Clock-out must be after clock-in'; end if;
  perform set_config('crew.trusted_punch', 'on', true);
  insert into public.time_entries (user_id, job_id, clock_in, clock_out, client_id, source,
                                   device_clock_in, device_clock_out, in_lat, in_lng, out_lat, out_lng)
  values (auth.uid(), p_job_id, p_clock_in, p_clock_out, p_client_id, 'Offline',
          p_clock_in, p_clock_out, p_in_lat, p_in_lng, p_out_lat, p_out_lng)
  returning * into e;
  perform set_config('crew.trusted_punch', 'off', true);
  return e;
end $$;

-- Existing guard forces server time for employees; let the two trusted
-- functions above and below pass their own times through.
create or replace function public.guard_time_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() or current_setting('crew.trusted_punch', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.clock_in := now(); new.clock_out := null; new.break_minutes := 0; new.break_started := null;
  else
    if old.voided_at is not null then raise exception 'This punch was replaced by a correction and cannot change'; end if;
    new.clock_in := old.clock_in;
    if new.clock_out is not null and old.clock_out is null then new.clock_out := now(); end if;
    if new.break_started is not null and old.break_started is null then new.break_started := now(); end if;
    new.voided_at := old.voided_at; new.voided_by := old.voided_by; new.void_reason := old.void_reason;
    new.replaces_entry_id := old.replaces_entry_id; new.source := old.source;
    new.meal_status := old.meal_status; new.meal_start := old.meal_start; new.meal_end := old.meal_end;
    new.meal_minutes := old.meal_minutes; new.meal_premium := old.meal_premium; new.meal_premium_reason := old.meal_premium_reason;
  end if;
  return new;
end $$;

-- Punches are never deleted, even by admins: they are voided by a correction.
drop policy if exists "admin delete" on public.time_entries;
-- Reviewers (not all office staff) read time; PMs only for their projects' people.
drop policy if exists "read own or office" on public.time_entries;
drop policy if exists "read own or reviewer" on public.time_entries;
create policy "read own or reviewer" on public.time_entries for select
  using (user_id = auth.uid() or public.can_review_user(user_id));
-- Audit every punch change, not only admin ones.
drop trigger if exists audit_time_entries on public.time_entries;
create trigger audit_time_entries after update or delete on public.time_entries
  for each row execute function public.audit_row();

-- ---------- Default meal period ----------
-- Company default: a 30-minute unpaid meal at 12:00 noon. Employees only
-- clock in and out; at clock-out they confirm the meal with one tap, or say
-- they took it at another time or could not take it. Nothing is deducted
-- without that confirmation, and a missed, short or late meal is flagged for
-- a meal premium (one extra hour at the regular rate) for finance to pay in QuickBooks.
create table if not exists public.crew_settings (
  id boolean primary key default true check (id),
  default_meal_start time not null default '12:00',
  default_meal_minutes integer not null default 30 check (default_meal_minutes >= 30),
  updated_at timestamptz not null default now()
);
insert into public.crew_settings (id) values (true) on conflict do nothing;
alter table public.crew_settings enable row level security;
drop policy if exists "staff read" on public.crew_settings;
create policy "staff read" on public.crew_settings for select using (public.is_staff());
drop policy if exists "admin edit" on public.crew_settings;
create policy "admin edit" on public.crew_settings for update using (public.is_admin()) with check (public.is_admin());

create or replace function public.confirm_meal(p_entry uuid, p_status text,
  p_meal_start timestamptz default null, p_meal_end timestamptz default null,
  p_rest_ok boolean default true, p_note text default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; cfg public.crew_settings; d date; worked numeric; ms timestamptz; me timestamptz; why text;
begin
  select * into e from public.time_entries where id = p_entry for update;
  if not found or (e.user_id <> auth.uid() and not public.can_review_user(e.user_id)) then raise exception 'Not allowed'; end if;
  if e.clock_out is null then raise exception 'Clock out first'; end if;
  if e.voided_at is not null then raise exception 'This punch was replaced by a correction'; end if;
  if e.user_id = auth.uid() and e.clock_out < now() - interval '72 hours' then
    raise exception 'Older shifts are changed through a correction request';
  end if;
  select * into cfg from public.crew_settings where id;
  worked := extract(epoch from (e.clock_out - e.clock_in)) / 3600;
  if worked <= 5 then
    p_status := 'Not required';
  elsif p_status = 'Taken as scheduled' then
    d := (e.clock_in at time zone 'America/Los_Angeles')::date;
    ms := (d + cfg.default_meal_start) at time zone 'America/Los_Angeles';
    me := ms + make_interval(mins => cfg.default_meal_minutes);
    if ms < e.clock_in or me > e.clock_out then
      raise exception 'The 12:00 meal is outside this shift. Choose "Taken at another time" and enter the times.';
    end if;
  elsif p_status = 'Taken at another time' then
    if p_meal_start is null or p_meal_end is null or p_meal_end <= p_meal_start
       or p_meal_start < e.clock_in or p_meal_end > e.clock_out then
      raise exception 'Enter a meal start and end inside the shift';
    end if;
    ms := p_meal_start; me := p_meal_end;
  elsif p_status <> 'Not taken' then
    raise exception 'Unknown meal answer';
  end if;
  -- Premium checks (simplified; counsel to confirm waiver rules for 5-6 hour shifts and second meals over 10 hours)
  if p_status = 'Not taken' then why := 'Meal not taken';
  elsif ms is not null and extract(epoch from (me - ms)) / 60 < 30 then why := 'Meal shorter than 30 minutes';
  elsif ms is not null and ms > e.clock_in + interval '5 hours' then why := 'Meal started after the 5th hour';
  end if;
  perform set_config('crew.trusted_punch', 'on', true);
  update public.time_entries set meal_status = p_status, meal_start = ms, meal_end = me,
         meal_minutes = coalesce(round(extract(epoch from (me - ms)) / 60)::int, 0),
         meal_premium = why is not null, meal_premium_reason = why,
         rest_breaks_confirmed = p_rest_ok, meal_note = left(p_note, 1000)
   where id = p_entry returning * into e;
  perform set_config('crew.trusted_punch', 'off', true);
  if why is not null then
    perform public.notify_roles(array['finance','admin'], 'time', 'Meal premium to review',
      (select full_name from public.profiles where id = e.user_id) || ': ' || why, '/office/timesheets');
  end if;
  return e;
end $$;

-- One tap at the end of the day: clock out and confirm the meal together.
create or replace function public.clock_out_shift(p_meal_status text,
  p_meal_start timestamptz default null, p_meal_end timestamptz default null,
  p_rest_ok boolean default true, p_note text default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare e public.time_entries;
begin
  select * into e from public.time_entries where user_id = auth.uid() and clock_out is null and voided_at is null for update;
  if not found then raise exception 'You are not clocked in'; end if;
  perform set_config('crew.trusted_punch', 'on', true);
  update public.time_entries set clock_out = now() where id = e.id;
  perform set_config('crew.trusted_punch', 'off', true);
  return public.confirm_meal(e.id, p_meal_status, p_meal_start, p_meal_end, p_rest_ok, p_note);
end $$;

-- ---------- break_entries ----------
create table if not exists public.break_entries (
  id uuid primary key default gen_random_uuid(),
  time_entry_id uuid not null references public.time_entries on delete restrict,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  kind text not null check (kind in ('Meal','Rest')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  client_id uuid,
  source text not null default 'App' check (source in ('App','Offline','Admin','Correction')),
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at > started_at)
);
create unique index if not exists break_entries_client on public.break_entries (user_id, client_id) where client_id is not null;
create unique index if not exists one_open_break on public.break_entries (user_id) where ended_at is null;
create index if not exists break_entries_entry on public.break_entries (time_entry_id);
alter table public.break_entries enable row level security;
drop policy if exists "own or reviewer read" on public.break_entries;
create policy "own or reviewer read" on public.break_entries for select
  using (user_id = auth.uid() or public.can_review_user(user_id));
drop policy if exists "own start" on public.break_entries;
create policy "own start" on public.break_entries for insert with check (
  user_id = auth.uid() and public.is_staff() and exists (
    select 1 from public.time_entries t where t.id = time_entry_id and t.user_id = auth.uid() and t.clock_out is null and t.voided_at is null));
drop policy if exists "own end open break" on public.break_entries;
create policy "own end open break" on public.break_entries for update
  using (user_id = auth.uid() and ended_at is null) with check (user_id = auth.uid());
create or replace function public.guard_break() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() or current_setting('crew.trusted_punch', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then new.started_at := now(); new.ended_at := null; new.source := 'App';
  else new.started_at := old.started_at; new.time_entry_id := old.time_entry_id;
       if new.ended_at is not null and old.ended_at is null then new.ended_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists break_guard on public.break_entries;
create trigger break_guard before insert or update on public.break_entries for each row execute function public.guard_break();
drop trigger if exists audit_break_entries on public.break_entries;
create trigger audit_break_entries after update or delete on public.break_entries for each row execute function public.audit_row();

-- ---------- Missing punches and corrections ----------
create table if not exists public.time_corrections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  time_entry_id uuid references public.time_entries on delete restrict,   -- null = missing punch
  kind text not null check (kind in ('Missing punch','Wrong time','Wrong project','Missed break')),
  requested_clock_in timestamptz,
  requested_clock_out timestamptz,
  requested_job_id uuid references public.jobs on delete set null,
  reason text not null check (length(reason) between 3 and 2000),
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected','Cancelled')),
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  review_note text,
  result_entry_id uuid references public.time_entries on delete restrict,
  created_at timestamptz not null default now(),
  check (requested_clock_out is null or requested_clock_in is null or requested_clock_out > requested_clock_in)
);
create index if not exists time_corrections_pending on public.time_corrections (status, created_at) where status = 'Pending';
alter table public.time_corrections enable row level security;
drop policy if exists "own or reviewer read" on public.time_corrections;
create policy "own or reviewer read" on public.time_corrections for select
  using (user_id = auth.uid() or public.can_review_user(user_id));
drop policy if exists "own request" on public.time_corrections;
create policy "own request" on public.time_corrections for insert with check (
  user_id = auth.uid() and public.is_staff() and status = 'Pending' and reviewed_by is null and result_entry_id is null
  and (time_entry_id is null or exists (select 1 from public.time_entries t where t.id = time_entry_id and t.user_id = auth.uid())));
-- Decisions only through review_time_correction().

create or replace function public.review_time_correction(p_id uuid, p_approve boolean, p_note text default null)
returns public.time_corrections
language plpgsql security definer set search_path = public as $$
declare c public.time_corrections; o public.time_entries; n public.time_entries;
begin
  select * into c from public.time_corrections where id = p_id for update;
  if not found then raise exception 'Correction not found'; end if;
  if c.status <> 'Pending' then raise exception 'Already decided'; end if;
  if not public.can_review_user(c.user_id) or not public.has_role(array['project_manager','executive','admin','finance']) then
    raise exception 'Not allowed';
  end if;
  if c.user_id = auth.uid() then raise exception 'You cannot approve your own correction'; end if;
  if p_approve and c.kind <> 'Missed break' then
    if c.time_entry_id is not null then
      select * into o from public.time_entries where id = c.time_entry_id for update;
    end if;
    perform set_config('crew.trusted_punch', 'on', true);
    insert into public.time_entries (user_id, job_id, job_name, clock_in, clock_out, source, replaces_entry_id, note)
    values (c.user_id, coalesce(c.requested_job_id, o.job_id), o.job_name,
            coalesce(c.requested_clock_in, o.clock_in), coalesce(c.requested_clock_out, o.clock_out),
            'Correction', o.id, 'Correction: ' || c.reason)
    returning * into n;
    if o.id is not null then
      update public.time_entries set voided_at = now(), voided_by = auth.uid(), void_reason = 'Replaced by correction ' || c.id
        where id = o.id;
    end if;
    perform set_config('crew.trusted_punch', 'off', true);
  end if;
  update public.time_corrections set status = case when p_approve then 'Approved' else 'Rejected' end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note, result_entry_id = n.id
   where id = p_id returning * into c;
  perform public.notify_user(c.user_id, 'time',
    case when p_approve then 'Time correction approved' else 'Time correction declined' end, p_note, '/crew');
  return c;
end $$;

-- Voided punches don't count toward hours. Existing week_hours() reads
-- time_entries; this view is what the app and the overtime engine should read.
create or replace view public.time_entries_effective with (security_invoker = true) as
  select * from public.time_entries where voided_at is null;

-- Hours engine update: voided punches no longer count, confirmed unpaid meal
-- periods (default 12:00-12:30, or break_entries) are deducted, and the California 7th-consecutive-day
-- rule is added (first 8 hours at 1.5x, beyond 8 at 2x when all 7 days of
-- the workweek are worked). Same signature as the live 0004 function.
create or replace function public.week_hours(uid uuid, ws date)
returns table (regular_hours numeric, overtime_hours numeric, double_hours numeric, open_shifts int)
language sql stable security definer set search_path = public as $$
  with e as (
    select t.*, coalesce((select sum(extract(epoch from (coalesce(b.ended_at, now()) - b.started_at)) / 60)
                          from public.break_entries b where b.time_entry_id = t.id and b.kind = 'Meal'), 0) as meal_min
    from public.time_entries t
    where t.user_id = uid and public.pacific_week(t.clock_in) = ws and t.voided_at is null
  ), d as (
    select (clock_in at time zone 'America/Los_Angeles')::date as day,
           sum(greatest(0, extract(epoch from (coalesce(clock_out, now()) - clock_in)) / 3600
                           - greatest(break_minutes, meal_min, meal_minutes) / 60.0)) as h,
           count(*) filter (where clock_out is null) as open_n
    from e group by 1
  ), k as (
    select d.*, (select count(*) from d) = 7 and day = ws + 6 as seventh from d
  ), s as (
    select coalesce(sum(case when seventh then 0 else least(h, 8) end), 0) as reg,
           coalesce(sum(case when seventh then least(h, 8) else greatest(least(h, 12) - 8, 0) end), 0) as ot,
           coalesce(sum(case when seventh then greatest(h - 8, 0) else greatest(h - 12, 0) end), 0) as dt,
           coalesce(sum(open_n), 0)::int as open_n
    from k
  )
  select round(least(reg, 40), 2), round(ot + greatest(reg - 40, 0), 2), round(dt, 2), open_n from s
$$;

-- ---------- daily_reports: employee submission to PM ----------
alter table public.daily_reports
  add column if not exists start_time time,
  add column if not exists end_time time,
  add column if not exists tasks_completed text check (length(tasks_completed) <= 8000),
  add column if not exists notes text check (length(notes) <= 8000),
  add column if not exists status text not null default 'Submitted' check (status in ('Draft','Submitted','Reviewed','Returned')),
  add column if not exists submitted_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text;
create index if not exists daily_reports_project_date on public.daily_reports (project_id, report_date desc);
-- Photos: existing project_files rows with category 'Photo' and daily_report_id.

-- ---------- timesheet_approvals: full history ----------
create table if not exists public.timesheet_approvals (
  id bigint generated always as identity primary key,
  timesheet_id uuid not null references public.timesheets on delete cascade,
  action text not null check (action in ('Submitted','Approved','Rejected','Reopened','Locked','Returned to draft')),
  actor_id uuid references public.profiles on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists timesheet_approvals_sheet on public.timesheet_approvals (timesheet_id, created_at);
alter table public.timesheet_approvals enable row level security;
drop policy if exists "own or reviewer read" on public.timesheet_approvals;
create policy "own or reviewer read" on public.timesheet_approvals for select using (exists (
  select 1 from public.timesheets t where t.id = timesheet_id and (t.user_id = auth.uid() or public.can_review_user(t.user_id))));
create or replace function public.log_timesheet_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'Draft' then return null; end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return null; end if;
  insert into public.timesheet_approvals (timesheet_id, action, actor_id, note)
  values (new.id,
          case new.status when 'Submitted' then 'Submitted' when 'Approved' then 'Approved' when 'Rejected' then 'Rejected'
                          when 'Locked' then 'Locked' else case when tg_op = 'UPDATE' and old.status = 'Locked' then 'Reopened' else 'Returned to draft' end end,
          auth.uid(),
          case when new.status in ('Approved','Rejected') then new.review_note when new.status = 'Submitted' then new.employee_note end);
  return null;
end $$;
drop trigger if exists timesheets_history on public.timesheets;
create trigger timesheets_history after insert or update on public.timesheets for each row execute function public.log_timesheet_status();
drop policy if exists "own or office read" on public.timesheets;
drop policy if exists "own or reviewer read" on public.timesheets;
create policy "own or reviewer read" on public.timesheets for select using (user_id = auth.uid() or public.can_review_user(user_id));

-- ---------- Payroll documents ----------
-- One upload batch per QuickBooks payroll run (pay stubs) or tax year (W-2s).
create table if not exists public.payroll_import_batches (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null check (doc_type in ('Pay stub','W-2','W-2c','1099-NEC')),
  pay_period_start date, pay_period_end date, pay_date date,
  tax_year integer check (tax_year between 2020 and 2100),
  source text not null default 'QuickBooks PDF' check (source in ('QuickBooks PDF','QuickBooks API')),
  status text not null default 'Review' check (status in ('Review','Finance approved','Published','Cancelled')),
  uploaded_by uuid default auth.uid() references public.profiles on delete set null,
  finance_reviewed_by uuid references public.profiles on delete set null,
  finance_reviewed_at timestamptz,
  published_by uuid references public.profiles on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  check ((doc_type = 'Pay stub' and pay_date is not null and pay_period_end >= pay_period_start)
      or (doc_type <> 'Pay stub' and tax_year is not null))
);

create table if not exists public.payroll_documents (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.payroll_import_batches on delete restrict,
  employee_id uuid references public.profiles on delete restrict,       -- null until matched
  doc_type text not null check (doc_type in ('Pay stub','W-2','W-2c','1099-NEC')),
  pay_period_start date, pay_period_end date, pay_date date, tax_year integer,
  storage_path text not null unique,                                     -- payroll-docs/<batch>/<id>.pdf
  file_sha256 text not null,
  original_filename text,
  match_status text not null default 'Unmatched' check (match_status in ('Matched','Unmatched','Duplicate','Manual')),
  match_method text check (match_method in ('Employee number','QuickBooks ID','Name','Manual')),
  status text not null default 'Pending' check (status in ('Pending','Published','Withdrawn')),
  published_at timestamptz,
  withdrawn_reason text,
  retain_until date not null,                                            -- pay date or Jan 31 after tax year, plus 4 years
  created_at timestamptz not null default now(),
  check (status <> 'Published' or (employee_id is not null and match_status in ('Matched','Manual')))
);
create unique index if not exists payroll_documents_hash on public.payroll_documents (file_sha256) where status <> 'Withdrawn';
create index if not exists payroll_documents_employee on public.payroll_documents (employee_id, doc_type, pay_date desc) where status = 'Published';
create index if not exists payroll_documents_batch on public.payroll_documents (batch_id);

-- Electronic delivery consent (IRS requires it for electronic W-2s).
create table if not exists public.document_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  consent_type text not null check (consent_type in ('Electronic W-2','Electronic pay statements','Location at punch')),
  granted boolean not null,
  disclosure_version text not null,
  device text,
  created_at timestamptz not null default now()
);   -- append-only: the latest row per type is the current choice
create index if not exists document_consents_latest on public.document_consents (user_id, consent_type, created_at desc);

-- Every publish, view, download, print, paper request: append-only.
create table if not exists public.document_events (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.payroll_documents on delete restrict,
  user_id uuid references public.profiles on delete set null,
  event text not null check (event in ('Published','Viewed','Downloaded','Printed','Shared','Paper requested','Paper mailed','Withdrawn')),
  device text,
  created_at timestamptz not null default now()
);
create index if not exists document_events_doc on public.document_events (document_id, created_at);

alter table public.payroll_import_batches enable row level security;
alter table public.payroll_documents enable row level security;
alter table public.document_consents enable row level security;
alter table public.document_events enable row level security;

drop policy if exists "payroll officers" on public.payroll_import_batches;
create policy "payroll officers" on public.payroll_import_batches for select using (public.is_payroll_officer());
drop policy if exists "payroll officers create" on public.payroll_import_batches;
create policy "payroll officers create" on public.payroll_import_batches for insert
  with check (public.is_payroll_officer() and status = 'Review');

drop policy if exists "own published or officer" on public.payroll_documents;
create policy "own published or officer" on public.payroll_documents for select
  using ((employee_id = auth.uid() and status = 'Published') or public.is_payroll_officer());
drop policy if exists "officer add" on public.payroll_documents;
create policy "officer add" on public.payroll_documents for insert
  with check (public.is_payroll_officer() and status = 'Pending');
drop policy if exists "officer match" on public.payroll_documents;
create policy "officer match" on public.payroll_documents for update
  using (public.is_payroll_officer() and status = 'Pending') with check (public.is_payroll_officer() and status = 'Pending');
-- No delete policy: documents are withdrawn, never deleted, within retention.

drop policy if exists "own or admin read" on public.document_consents;
create policy "own or admin read" on public.document_consents for select using (user_id = auth.uid() or public.is_payroll_officer());
drop policy if exists "own record" on public.document_consents;
create policy "own record" on public.document_consents for insert with check (user_id = auth.uid());

drop policy if exists "own or officer read" on public.document_events;
create policy "own or officer read" on public.document_events for select using (user_id = auth.uid() or public.is_payroll_officer());
-- Inserts only through log_document_event() / publish function.

-- Finance confirms the match list; an admin publishes (two people, both 2FA).
create or replace function public.finance_approve_batch(p_batch uuid) returns public.payroll_import_batches
language plpgsql security definer set search_path = public as $$
declare b public.payroll_import_batches; bad integer;
begin
  if not (public.has_role(array['finance','executive','admin']) and public.is_aal2()) then raise exception 'Two-factor finance sign-in required'; end if;
  select * into b from public.payroll_import_batches where id = p_batch for update;
  if b.status <> 'Review' then raise exception 'Batch is not in review'; end if;
  select count(*) into bad from public.payroll_documents where batch_id = p_batch and status = 'Pending' and match_status in ('Unmatched','Duplicate');
  if bad > 0 then raise exception '% document(s) still unmatched or duplicate', bad; end if;
  update public.payroll_import_batches set status = 'Finance approved', finance_reviewed_by = auth.uid(), finance_reviewed_at = now()
   where id = p_batch returning * into b;
  return b;
end $$;

create or replace function public.publish_payroll_batch(p_batch uuid) returns public.payroll_import_batches
language plpgsql security definer set search_path = public as $$
declare b public.payroll_import_batches; d record;
begin
  if not (public.is_admin() and public.is_aal2()) then raise exception 'Two-factor administrator sign-in required'; end if;
  select * into b from public.payroll_import_batches where id = p_batch for update;
  if b.status <> 'Finance approved' then raise exception 'Finance must approve the batch first'; end if;
  for d in update public.payroll_documents set status = 'Published', published_at = now()
             where batch_id = p_batch and status = 'Pending' returning id, employee_id, doc_type loop
    insert into public.document_events (document_id, user_id, event) values (d.id, auth.uid(), 'Published');
    -- No amounts in the text: push notifications are built from this row.
    perform public.notify_user(d.employee_id, 'payroll',
      case when d.doc_type = 'Pay stub' then 'Your pay statement is ready' else 'Your ' || d.doc_type || ' is ready' end,
      'Open Rosenex Crew to view it.', '/pay');
  end loop;
  update public.payroll_import_batches set status = 'Published', published_by = auth.uid(), published_at = now()
   where id = p_batch returning * into b;
  return b;
end $$;

-- Withdraw a wrong document (kept for the record, hidden from the employee).
create or replace function public.withdraw_payroll_document(p_doc uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() and public.is_aal2()) then raise exception 'Two-factor administrator sign-in required'; end if;
  if coalesce(length(p_reason), 0) < 3 then raise exception 'A reason is required'; end if;
  update public.payroll_documents set status = 'Withdrawn', withdrawn_reason = p_reason where id = p_doc;
  insert into public.document_events (document_id, user_id, event) values (p_doc, auth.uid(), 'Withdrawn');
end $$;

-- The app calls this before it requests a 60-second signed download link.
create or replace function public.log_document_event(p_doc uuid, p_event text, p_device text default null) returns void
language plpgsql security definer set search_path = public as $$
declare d public.payroll_documents;
begin
  if p_event not in ('Viewed','Downloaded','Printed','Shared','Paper requested') then raise exception 'Unknown event'; end if;
  select * into d from public.payroll_documents where id = p_doc;
  if not found or d.status <> 'Published' or d.employee_id <> auth.uid() then raise exception 'Not allowed'; end if;
  insert into public.document_events (document_id, user_id, event, device) values (p_doc, auth.uid(), p_event, left(p_device, 200));
  if p_event = 'Paper requested' then
    perform public.notify_roles(array['finance','admin'], 'payroll', 'Paper copy requested',
      (select full_name from public.profiles where id = auth.uid()) || ' asked for a paper ' || d.doc_type, '/office/payroll');
  end if;
end $$;

-- Private bucket. Path: <batch id>/<document id>.pdf
insert into storage.buckets (id, name, public) values ('payroll-docs', 'payroll-docs', false) on conflict do nothing;
drop policy if exists "payroll docs read" on storage.objects;
create policy "payroll docs read" on storage.objects for select to authenticated using (
  bucket_id = 'payroll-docs' and exists (
    select 1 from public.payroll_documents d where d.storage_path = name
      and ((d.employee_id = auth.uid() and d.status = 'Published') or public.is_payroll_officer())));
drop policy if exists "payroll docs upload" on storage.objects;
create policy "payroll docs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'payroll-docs' and public.is_payroll_officer());
-- No update or delete policy on payroll-docs: files are immutable.

-- ---------- device_tokens (Apple push) ----------
create table if not exists public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  token text not null unique,
  platform text not null default 'ios' check (platform in ('ios','ipados','android')),
  app_version text,
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists device_tokens_user on public.device_tokens (user_id) where revoked_at is null;
alter table public.device_tokens enable row level security;
drop policy if exists "own devices" on public.device_tokens;
create policy "own devices" on public.device_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_staff());

-- ---------- notifications and announcements ----------
alter table public.notifications
  add column if not exists category text,
  add column if not exists push_sent_at timestamptz,
  add column if not exists push_error text;
create index if not exists notifications_push_queue on public.notifications (created_at) where push_sent_at is null;

alter table public.announcements
  add column if not exists audience text not null default 'Everyone' check (audience in ('Everyone','Project','Person')),
  add column if not exists project_id uuid references public.jobs on delete cascade,
  add column if not exists user_id uuid references public.profiles on delete cascade,
  add column if not exists publish_at timestamptz not null default now(),
  add column if not exists expires_at timestamptz;

-- ---------- Deactivation ----------
-- Ends app access at once: role checks read profiles.active, push tokens are
-- revoked here, and the deactivate-employee Edge Function signs the user out
-- of every device through the Supabase Auth admin API (service key stays server-side).
create or replace function public.deactivate_employee(p_user uuid, p_last_day date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() and public.is_aal2()) then raise exception 'Two-factor administrator sign-in required'; end if;
  if p_user = auth.uid() then raise exception 'You cannot deactivate yourself'; end if;
  update public.profiles set active = false, employment_status = 'Terminated', terminated_on = p_last_day, deactivated_at = now()
   where id = p_user;
  update public.device_tokens set revoked_at = now() where user_id = p_user and revoked_at is null;
end $$;

-- ---------- Audit coverage for new tables ----------
do $$
declare t text;
begin
  foreach t in array array['schedules','time_corrections','payroll_import_batches','payroll_documents'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- ---------- Grants ----------
grant select on public.employees, public.user_roles, public.projects, public.project_assignments,
  public.audit_logs, public.company_announcements, public.time_entries_effective to authenticated;
grant select, insert, update, delete on public.schedules to authenticated;
grant select, insert, update on public.break_entries, public.payroll_documents, public.device_tokens to authenticated;
grant delete on public.device_tokens to authenticated;
grant select, insert on public.time_corrections, public.payroll_import_batches, public.document_consents to authenticated;
grant select on public.timesheet_approvals, public.document_events to authenticated;
grant execute on function public.is_aal2(), public.is_payroll_officer(), public.can_review_user(uuid),
  public.record_offline_punch(uuid, uuid, timestamptz, timestamptz, double precision, double precision, double precision, double precision),
  public.review_time_correction(uuid, boolean, text), public.finance_approve_batch(uuid), public.publish_payroll_batch(uuid),
  public.withdraw_payroll_document(uuid, text), public.log_document_event(uuid, text, text),
  public.deactivate_employee(uuid, date),
  public.confirm_meal(uuid, text, timestamptz, timestamptz, boolean, text),
  public.clock_out_shift(text, timestamptz, timestamptz, boolean, text) to authenticated;
grant select, update on public.crew_settings to authenticated;
