-- Rosenex Phase 3: weekly timesheets (submit -> approve -> lock for payroll) and the approvals engine
-- (time off, purchases, change orders, bid sign-off). Run once in Supabase after 0003.
begin;

-- ============ Timesheets ============
-- Weeks run Monday-Sunday, Pacific time.
create or replace function public.pacific_week(ts timestamptz) returns date
language sql immutable as $$ select date_trunc('week', ts at time zone 'America/Los_Angeles')::date $$;

create table if not exists public.timesheets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  status text not null default 'Draft' check (status in ('Draft','Submitted','Approved','Rejected','Locked')),
  regular_hours numeric not null default 0,
  overtime_hours numeric not null default 0,
  double_hours numeric not null default 0,
  employee_note text,
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  review_note text,
  locked_by uuid references public.profiles on delete set null,
  locked_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);
create index if not exists timesheets_week on public.timesheets (week_start, status);
alter table public.timesheets enable row level security;
drop policy if exists "own or office read" on public.timesheets;
create policy "own or office read" on public.timesheets for select using (user_id = auth.uid() or public.is_office());
-- All writes go through the functions below.
revoke insert, update, delete on public.timesheets from authenticated, anon;
grant select on public.timesheets to authenticated;

-- California daily overtime: over 8 h in a day = 1.5x, over 12 h = 2x; regular hours over 40 in a week = 1.5x.
create or replace function public.week_hours(uid uuid, ws date)
returns table (regular_hours numeric, overtime_hours numeric, double_hours numeric, open_shifts int)
language sql stable security definer set search_path = public as $$
  with d as (
    select (clock_in at time zone 'America/Los_Angeles')::date as day,
           sum(greatest(0, extract(epoch from (coalesce(clock_out, now()) - clock_in)) / 3600 - break_minutes / 60.0)) as h,
           count(*) filter (where clock_out is null) as open_n
    from public.time_entries
    where user_id = uid and public.pacific_week(clock_in) = ws
    group by 1
  ), s as (
    select coalesce(sum(least(h, 8)), 0) as reg, coalesce(sum(greatest(least(h, 12) - 8, 0)), 0) as ot,
           coalesce(sum(greatest(h - 12, 0)), 0) as dt, coalesce(sum(open_n), 0)::int as open_n
    from d
  )
  select round(least(reg, 40), 2), round(ot + greatest(reg - 40, 0), 2), round(dt, 2), open_n from s
$$;

create or replace function public.can_approve_time() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(array['project_manager','executive','admin'])
$$;

-- Employee submits a week. Re-submitting a Draft or Rejected week is allowed.
create or replace function public.submit_timesheet(p_week date, p_note text default null) returns public.timesheets
language plpgsql security definer set search_path = public as $$
declare h record; t public.timesheets; who text;
begin
  if not public.is_staff() then raise exception 'Only staff submit timesheets'; end if;
  if extract(isodow from p_week) <> 1 then raise exception 'Weeks start on Monday'; end if;
  if p_week > public.pacific_week(now()) then raise exception 'You cannot submit a future week'; end if;
  select * into h from public.week_hours(auth.uid(), p_week);
  if h.open_shifts > 0 then raise exception 'Clock out before submitting this week'; end if;
  if h.regular_hours + h.overtime_hours + h.double_hours = 0 then raise exception 'There are no hours in this week'; end if;
  select * into t from public.timesheets where user_id = auth.uid() and week_start = p_week for update;
  if found and t.status in ('Submitted','Approved','Locked') then
    raise exception 'This week is already %', lower(t.status);
  end if;
  insert into public.timesheets as ts (user_id, week_start, status, regular_hours, overtime_hours, double_hours, employee_note, submitted_at,
                                 reviewed_by, reviewed_at, review_note)
  values (auth.uid(), p_week, 'Submitted', h.regular_hours, h.overtime_hours, h.double_hours, nullif(trim(p_note), ''), now(), null, null, null)
  on conflict (user_id, week_start) do update set status = 'Submitted', regular_hours = excluded.regular_hours,
    overtime_hours = excluded.overtime_hours, double_hours = excluded.double_hours, employee_note = excluded.employee_note,
    submitted_at = now(), reviewed_by = null, reviewed_at = null, review_note = null, updated_at = now()
  returning * into t;
  select coalesce(full_name, email) into who from public.profiles where id = auth.uid();
  perform public.notify_roles(array['project_manager','executive','admin'], 'timesheet',
    'Timesheet submitted: ' || who,
    'Week of ' || to_char(p_week, 'Mon DD') || ' · ' || (t.regular_hours + t.overtime_hours + t.double_hours) || ' h',
    '/office/timesheets?week=' || p_week, auth.uid());
  return t;
end $$;

-- Approver approves or rejects a submitted week. Nobody approves their own.
create or replace function public.review_timesheet(p_id uuid, p_approve boolean, p_note text default null) returns public.timesheets
language plpgsql security definer set search_path = public as $$
declare t public.timesheets;
begin
  if not public.can_approve_time() then raise exception 'Only a project manager, executive or admin can approve time'; end if;
  select * into t from public.timesheets where id = p_id for update;
  if not found then raise exception 'Timesheet not found'; end if;
  if t.user_id = auth.uid() then raise exception 'You cannot approve your own timesheet'; end if;
  if t.status <> 'Submitted' then raise exception 'Only submitted timesheets can be reviewed (this one is %)', lower(t.status); end if;
  if not p_approve and coalesce(trim(p_note), '') = '' then raise exception 'Give a reason when sending a timesheet back'; end if;
  update public.timesheets set status = case when p_approve then 'Approved' else 'Rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(trim(p_note), ''), updated_at = now()
  where id = p_id returning * into t;
  perform public.notify_user(t.user_id, 'timesheet',
    case when p_approve then 'Timesheet approved' else 'Timesheet sent back' end || ': week of ' || to_char(t.week_start, 'Mon DD'),
    coalesce(t.review_note, (t.regular_hours + t.overtime_hours + t.double_hours) || ' h approved'),
    '/timesheets?week=' || t.week_start);
  return t;
end $$;

-- The CEO/administrator locks a finished week's approved timesheets once payroll is run. Locked weeks can't change.
create or replace function public.lock_timesheets(p_week date) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.has_role(array['finance','executive','admin']) then raise exception 'Only the CEO/administrator can lock payroll'; end if;
  if p_week + 7 > (now() at time zone 'America/Los_Angeles')::date then raise exception 'You can lock a week only after it ends'; end if;
  update public.timesheets set status = 'Locked', locked_by = auth.uid(), locked_at = now(), updated_at = now()
  where week_start = p_week and status = 'Approved';
  get diagnostics n = row_count;
  return n;
end $$;

-- Admin/executive can reopen an approved (not locked) week so punches can be corrected.
create or replace function public.reopen_timesheet(p_id uuid, p_note text) returns public.timesheets
language plpgsql security definer set search_path = public as $$
declare t public.timesheets;
begin
  if not public.is_admin() then raise exception 'Only an administrator can reopen a timesheet'; end if;
  update public.timesheets set status = 'Rejected', reviewed_by = auth.uid(), reviewed_at = now(),
    review_note = coalesce(nullif(trim(p_note), ''), 'Reopened for corrections'), updated_at = now()
  where id = p_id and status in ('Submitted','Approved') returning * into t;
  if not found then raise exception 'Only submitted or approved (not locked) timesheets can be reopened'; end if;
  perform public.notify_user(t.user_id, 'timesheet', 'Timesheet reopened: week of ' || to_char(t.week_start, 'Mon DD'),
    t.review_note, '/timesheets?week=' || t.week_start);
  return t;
end $$;

-- Punches in a submitted/approved week send it back to Draft (it must be resubmitted). Locked weeks can't change.
create or replace function public.time_entry_week_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare w date; t public.timesheets;
begin
  for w in select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then public.pacific_week(old.clock_in) end,
      case when tg_op <> 'DELETE' then public.pacific_week(new.clock_in) end]) x where x is not null loop
    select * into t from public.timesheets
      where user_id = coalesce(case when tg_op <> 'DELETE' then new.user_id end, old.user_id) and week_start = w for update;
    if found then
      if t.status = 'Locked' then raise exception 'Payroll for the week of % is locked. Ask the CEO/administrator to make the correction.', to_char(w, 'Mon DD'); end if;
      if t.status in ('Submitted','Approved') then
        update public.timesheets set status = 'Draft', updated_at = now(),
          review_note = 'Time changed after ' || lower(t.status) || '; resubmit the week' where id = t.id;
        perform public.notify_user(t.user_id, 'timesheet', 'Resubmit your timesheet: week of ' || to_char(w, 'Mon DD'),
          'Time was changed after the week was ' || lower(t.status) || '.', '/timesheets?week=' || w);
      end if;
    end if;
  end loop;
  return coalesce(new, old);
end $$;
drop trigger if exists time_entries_week_guard on public.time_entries;
create trigger time_entries_week_guard before insert or update or delete on public.time_entries
  for each row execute function public.time_entry_week_guard();

grant execute on function public.submit_timesheet(date, text), public.review_timesheet(uuid, boolean, text),
  public.lock_timesheets(date), public.reopen_timesheet(uuid, text), public.can_approve_time() to authenticated;

-- week_hours is security definer: only the person themselves or office staff may ask about someone.
create or replace function public.week_hours_checked(uid uuid, ws date)
returns table (regular_hours numeric, overtime_hours numeric, double_hours numeric, open_shifts int)
language sql stable security definer set search_path = public as $$
  select * from public.week_hours(uid, ws) where uid = auth.uid() or public.is_office()
$$;
revoke execute on function public.week_hours(uuid, date) from public, anon, authenticated;
grant execute on function public.week_hours_checked(uuid, date) to authenticated;

-- ============ Approvals engine ============
create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('Time off','Purchase','Change order','Bid sign-off','Other')),
  title text not null check (length(title) between 1 and 200),
  details text,
  amount numeric check (amount is null or amount >= 0),
  project_id uuid references public.jobs on delete set null,
  bid_id uuid references public.bids on delete set null,
  start_date date, end_date date,
  requested_by uuid not null default auth.uid() references public.profiles on delete cascade,
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected','Cancelled')),
  decided_by uuid references public.profiles on delete set null,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index if not exists approvals_status on public.approvals (status, created_at desc);
alter table public.approvals enable row level security;

-- Who signs off: time off -> PM/exec/admin; purchases up to $5,000 -> PM/exec/admin, above -> exec/admin;
-- change orders and bid sign-off -> exec/admin; other -> exec/admin.
create or replace function public.approver_roles(p_kind text, p_amount numeric) returns text[]
language sql immutable as $$
  select case
    when p_kind = 'Time off' then array['project_manager','executive','admin']
    when p_kind = 'Purchase' and coalesce(p_amount, 0) <= 5000 then array['project_manager','executive','admin']
    else array['executive','admin'] end
$$;
create or replace function public.can_decide(a public.approvals) returns boolean
language sql stable security definer set search_path = public as $$
  select a.requested_by is distinct from auth.uid() and public.has_role(public.approver_roles(a.kind, a.amount))
$$;

drop policy if exists "own, office read" on public.approvals;
drop policy if exists "staff request" on public.approvals;
create policy "own, office read" on public.approvals for select using (requested_by = auth.uid() or public.is_office());
create policy "staff request" on public.approvals for insert with check (
  requested_by = auth.uid() and public.is_staff() and status = 'Pending' and decided_by is null
  and (kind not in ('Change order','Bid sign-off') or public.is_office())
  and (project_id is null or public.can_see_project(project_id)));
revoke update, delete on public.approvals from authenticated;
grant select, insert on public.approvals to authenticated;

create or replace function public.decide_approval(p_id uuid, p_approve boolean, p_note text default null) returns public.approvals
language plpgsql security definer set search_path = public as $$
declare a public.approvals;
begin
  select * into a from public.approvals where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if a.status <> 'Pending' then raise exception 'This request is already %', lower(a.status); end if;
  if a.requested_by = auth.uid() then raise exception 'You cannot approve your own request'; end if;
  if not public.can_decide(a) then raise exception 'This request needs sign-off from: %',
    array_to_string(array(select initcap(replace(x, '_', ' ')) from unnest(public.approver_roles(a.kind, a.amount)) x), ', '); end if;
  if not p_approve and coalesce(trim(p_note), '') = '' then raise exception 'Give a reason when rejecting'; end if;
  update public.approvals set status = case when p_approve then 'Approved' else 'Rejected' end,
    decided_by = auth.uid(), decided_at = now(), decision_note = nullif(trim(p_note), '')
  where id = p_id returning * into a;
  perform public.notify_user(a.requested_by, 'approval', a.kind || ' ' || lower(a.status) || ': ' || a.title,
    a.decision_note, '/approvals/' || a.id);
  return a;
end $$;

create or replace function public.cancel_approval(p_id uuid) returns public.approvals
language plpgsql security definer set search_path = public as $$
declare a public.approvals;
begin
  update public.approvals set status = 'Cancelled', decided_at = now()
  where id = p_id and requested_by = auth.uid() and status = 'Pending' returning * into a;
  if not found then raise exception 'Only your own pending requests can be cancelled'; end if;
  return a;
end $$;
grant execute on function public.decide_approval(uuid, boolean, text), public.cancel_approval(uuid),
  public.can_decide(public.approvals), public.approver_roles(text, numeric) to authenticated;

create or replace function public.on_approval_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  select coalesce(full_name, email) into who from public.profiles where id = new.requested_by;
  perform public.notify_roles(public.approver_roles(new.kind, new.amount), 'approval',
    new.kind || ' request: ' || new.title,
    concat_ws(' · ', who, case when new.amount is not null then to_char(new.amount, 'FM$999,999,990.00') end,
      case when new.start_date is not null then to_char(new.start_date, 'Mon DD') || coalesce(' to ' || to_char(new.end_date, 'Mon DD'), '') end),
    '/approvals/' || new.id, new.requested_by);
  return null;
end $$;
drop trigger if exists approvals_notify on public.approvals;
create trigger approvals_notify after insert on public.approvals for each row execute function public.on_approval_insert();

-- ============ Audit ============
drop trigger if exists audit_timesheets on public.timesheets;
create trigger audit_timesheets after insert or update or delete on public.timesheets for each row execute function public.audit_row();
drop trigger if exists audit_approvals on public.approvals;
create trigger audit_approvals after insert or update or delete on public.approvals for each row execute function public.audit_row();

commit;
