-- =====================================================================
-- Rosenex Crew: field tools (schedule details, safety, offline close)
-- =====================================================================
-- Safe on top of 0001-0007. Re-runnable. Do not apply to production from
-- the app repo; Rosenex reviews and runs this file.
--
-- What 0007 already provides, and this file does not copy:
--   schedules, timesheets, week_hours (including 7th-consecutive-day),
--   payroll_documents, document_consents, announcements, device_tokens,
--   daily_reports, project_files, record_offline_punch.
--
-- This file adds only the gaps:
--   * A schedule read that returns the job address and foreman phone
--     without the job's contract or budget.
--   * Project managers can review time only for people on their projects
--     (the same rule 0007 already uses for reading punches).
--   * Announcements respect audience, publish time, and expiry.
--   * Company handbook / policy / safety manual can be shown to the crew.
--     Licenses, insurance, bonds, and tax files stay office-only.
--   * Toolbox talks with attendee signatures, and safety forms.
--   * Offline clock-out of a punch that started on the server, and an
--     offline punch that carries the meal answer.
--   * Push handoff to Expo when pg_net is installed. No service key.
-- =====================================================================

-- ---------- Who is actually on this job ----------
-- Scheduled crew are not always project_members. They can file a report
-- and a tailgate for that job without seeing the contract value.
create or replace function public.on_scheduled_job(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select pid is not null and public.is_staff() and exists (
    select 1 from public.schedules s
    where s.project_id = pid and s.user_id = auth.uid() and s.published_at is not null
      and s.work_date between (current_date - 21) and (current_date + 1))
$$;

-- The job's own PM or superintendent, or an administrator. Not every PM.
create or replace function public.manages_this_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select pid is not null and (
    public.is_admin()
    or exists (select 1 from public.jobs j where j.id = pid and auth.uid() in (j.pm_id, j.super_id)))
$$;

create or replace function public.crew_on_job(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_project_member(pid) or public.on_scheduled_job(pid) or public.manages_this_project(pid)
$$;

-- ---------- Who the person is for taxes, and whether they still work here ----------
-- w2 is the default. Rosenex's crews are employees unless an administrator
-- marks them as a 1099 contractor. Nobody is assumed to be a contractor.
alter table public.profiles
  add column if not exists worker_class text not null default 'w2'
    check (worker_class in ('w2','contractor')),
  add column if not exists access_state text not null default 'staff'
    check (access_state in ('staff','former','disabled'));

create or replace function public.my_access() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when not p.active or p.access_state = 'disabled' then 'disabled'
      when p.access_state = 'former' then 'former'
      else 'staff' end
    from public.profiles p where p.id = auth.uid()), 'disabled')
$$;

-- Staff checks stay on active accounts that still work here. A former
-- employee can sign in, but is_staff() is false, so they cannot clock in,
-- read the directory, or open anyone else's work.
create or replace function public.has_role(roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select role = any(roles) and active and coalesce(access_state, 'staff') = 'staff'
    from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.guard_profile_crew_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and (
       new.employee_no is distinct from old.employee_no or new.pay_type is distinct from old.pay_type or
       new.employment_status is distinct from old.employment_status or new.terminated_on is distinct from old.terminated_on or
       new.qbo_employee_id is distinct from old.qbo_employee_id or new.deactivated_at is distinct from old.deactivated_at or
       new.worker_class is distinct from old.worker_class or new.access_state is distinct from old.access_state) then
    raise exception 'Only an administrator can change this';
  end if;
  if not new.active then new.access_state := 'disabled'; end if;
  if new.access_state = 'former' then new.active := true; end if;
  return new;
end $$;

-- Leaving employment keeps document access. Full lockout is a separate step.
create or replace function public.deactivate_employee(p_user uuid, p_last_day date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() and public.is_aal2()) then raise exception 'Two-factor administrator sign-in required'; end if;
  if p_user = auth.uid() then raise exception 'You cannot deactivate yourself'; end if;
  update public.profiles set active = true, access_state = 'former', employment_status = 'Terminated',
         terminated_on = p_last_day, deactivated_at = now()
   where id = p_user;
  update public.device_tokens set revoked_at = now() where user_id = p_user and revoked_at is null;
end $$;

create or replace function public.disable_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() and public.is_aal2()) then raise exception 'Two-factor administrator sign-in required'; end if;
  if p_user = auth.uid() then raise exception 'You cannot disable yourself'; end if;
  update public.profiles set active = false, access_state = 'disabled', deactivated_at = now() where id = p_user;
  update public.device_tokens set revoked_at = now() where user_id = p_user and revoked_at is null;
end $$;

-- Which published tax and pay files this person is allowed to open.
-- W-2 employees: pay stubs, W-2, W-2c, and the W-4 on file.
-- Contractors: W-9 and 1099-NEC. A file of the wrong kind stays hidden.
create or replace function public.payroll_doc_matches(uid uuid, p_doc_type text) returns boolean
language sql stable security definer set search_path = public as $$
  select case coalesce((select worker_class from public.profiles where id = uid), 'w2')
    when 'contractor' then p_doc_type in ('1099-NEC','W-9')
    else p_doc_type in ('Pay stub','W-2','W-2c','W-4') end
$$;

-- The job's PM can see shifts on their job even before the person is on the
-- crew list. Another PM cannot. Employees still see only their own published shifts.
drop policy if exists "own published or reviewer" on public.schedules;
create policy "own published or reviewer" on public.schedules for select using (
  (user_id = auth.uid() and published_at is not null and public.my_access() = 'staff')
  or public.can_review_user(user_id)
  or public.manages_this_project(project_id));
-- "managers write" used can_manage_project, which is true for every project
-- manager. Replace it so only this job's PM, superintendent, or an admin writes.
drop policy if exists "managers write" on public.schedules;
drop policy if exists "job leads write schedules" on public.schedules;
create policy "job leads write schedules" on public.schedules for all
  using (public.manages_this_project(project_id))
  with check (public.manages_this_project(project_id));

alter table public.schedules add column if not exists report_time time;

-- ---------- Schedule the phone can show ----------
create or replace function public.my_schedule(p_from date, p_to date)
returns table (
  id uuid, work_date date, report_time time, start_time time, end_time time, notes text,
  project_id uuid, project_name text, job_no text, address text,
  contact_name text, contact_phone text, contact_role text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then return; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 62 then
    raise exception 'Choose a range of 62 days or less';
  end if;
  return query
  select s.id, s.work_date, coalesce(s.report_time, s.start_time), s.start_time, s.end_time, s.notes,
         j.id, j.name, j.job_no, j.location,
         coalesce(sup.full_name, pm.full_name),
         coalesce(sup.phone, pm.phone),
         case when j.super_id is not null then 'Foreman' when j.pm_id is not null then 'Project manager' end
  from public.schedules s
  left join public.jobs j on j.id = s.project_id
  left join public.profiles sup on sup.id = j.super_id
  left join public.profiles pm on pm.id = j.pm_id
  where s.user_id = auth.uid() and s.published_at is not null
    and s.work_date between p_from and p_to
  order by s.work_date, s.start_time;
end $$;

create or replace function public.my_job_sites()
returns table (id uuid, name text, job_no text, location text)
language sql stable security definer set search_path = public as $$
  select j.id, j.name, j.job_no, j.location
  from public.jobs j
  where public.crew_on_job(j.id) and j.active
  order by j.name
$$;

-- ---------- Timesheet review matches who the PM can see ----------
create or replace function public.week_hours_checked(uid uuid, ws date)
returns table (regular_hours numeric, overtime_hours numeric, double_hours numeric, open_shifts int)
language sql stable security definer set search_path = public as $$
  select * from public.week_hours(uid, ws)
  where (uid = auth.uid() and public.my_access() = 'staff') or public.can_review_user(uid)
$$;

create or replace function public.review_timesheet(p_id uuid, p_approve boolean, p_note text default null) returns public.timesheets
language plpgsql security definer set search_path = public as $$
declare t public.timesheets;
begin
  if not public.can_approve_time() then raise exception 'Only a project manager, executive or admin can approve time'; end if;
  select * into t from public.timesheets where id = p_id for update;
  if not found then raise exception 'Timesheet not found'; end if;
  if t.user_id = auth.uid() then raise exception 'You cannot approve your own timesheet'; end if;
  if t.status <> 'Submitted' then raise exception 'Only submitted timesheets can be reviewed (this one is %)', lower(t.status); end if;
  if not public.can_review_user(t.user_id) then raise exception 'You can only review time for people on your projects'; end if;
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

-- ---------- Announcements: audience, publish time, expiry ----------
drop policy if exists "staff read" on public.announcements;
drop policy if exists "visible announcements" on public.announcements;
create policy "visible announcements" on public.announcements for select using (
  public.is_office()
  or (
    public.is_staff()
    and publish_at <= now()
    and (expires_at is null or expires_at > now())
    and (
      audience = 'Everyone'
      or (audience = 'Person' and user_id = auth.uid())
      or (audience = 'Project' and project_id is not null and public.crew_on_job(project_id))
    )
  )
);

-- ---------- Company documents the crew may open ----------
alter table public.company_documents add column if not exists crew_visible boolean not null default false;
do $$
declare c name;
begin
  select con.conname into c from pg_constraint con
  where con.conrelid = 'public.company_documents'::regclass and con.contype = 'c'
    and pg_get_constraintdef(con.oid) like '%License%';
  if c is not null then
    execute format('alter table public.company_documents drop constraint %I', c);
  end if;
end $$;
alter table public.company_documents add constraint company_documents_category_check
  check (category in ('License','Insurance','Bond','DIR / prevailing wage','Certification','Safety','Tax / W-9','Policy','Handbook','Other'));

drop policy if exists "office or holder read" on public.company_documents;
create policy "office, holder, or published crew docs" on public.company_documents for select using (
  public.is_office()
  or (holder_id = auth.uid() and public.my_access() in ('staff','former'))
  or (crew_visible and holder_id is null and public.is_staff()
      and category in ('Policy','Handbook','Safety','Other'))
);

drop policy if exists "company docs read" on storage.objects;
create policy "company docs read" on storage.objects for select to authenticated using (
  bucket_id = 'company-docs' and exists (
    select 1 from public.company_documents d where d.id = public.path_project(storage.objects.name)
      and (
        public.is_office()
        or (d.holder_id = auth.uid() and public.my_access() in ('staff','former'))
        or (d.crew_visible and d.holder_id is null and public.is_staff()
            and d.category in ('Policy','Handbook','Safety','Other')))));

-- ---------- Daily reports and photos for scheduled crew ----------
drop policy if exists "team read" on public.daily_reports;
drop policy if exists "team write" on public.daily_reports;
create policy "team read" on public.daily_reports for select using (
  public.can_see_project(project_id) or author_id = auth.uid() or public.on_scheduled_job(project_id));
create policy "team write" on public.daily_reports for insert with check (
  author_id = auth.uid() and (public.can_see_project(project_id) or public.on_scheduled_job(project_id)));

drop policy if exists "team read" on public.project_files;
drop policy if exists "team upload" on public.project_files;
create policy "team read" on public.project_files for select using (
  public.can_see_project(project_id)
  or uploaded_by = auth.uid()
  or (public.on_scheduled_job(project_id) and category = 'Photo'));
create policy "team upload" on public.project_files for insert with check (
  uploaded_by = auth.uid() and path like project_id::text || '/%' and (
    public.can_see_project(project_id)
    or (public.on_scheduled_job(project_id) and category = 'Photo' and path like project_id::text || '/photos/%')));

drop policy if exists "project files read" on storage.objects;
drop policy if exists "project files upload" on storage.objects;
create policy "project files read" on storage.objects for select to authenticated using (
  bucket_id = 'project-files' and (
    public.can_see_project(public.path_project(name))
    or owner = auth.uid()
    or (public.on_scheduled_job(public.path_project(name)) and name like public.path_project(name)::text || '/photos/%')));
create policy "project files upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'project-files' and (
    public.can_see_project(public.path_project(name))
    or (public.on_scheduled_job(public.path_project(name)) and name like public.path_project(name)::text || '/photos/%')));

-- ---------- Offline punch that includes the meal, and closing a live punch ----------
create or replace function public.record_offline_shift(
  p_client_id uuid, p_job_id uuid, p_clock_in timestamptz, p_clock_out timestamptz,
  p_in_lat double precision default null, p_in_lng double precision default null,
  p_out_lat double precision default null, p_out_lng double precision default null,
  p_job_name text default null, p_meal_status text default null,
  p_meal_start timestamptz default null, p_meal_end timestamptz default null,
  p_note text default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; existing boolean;
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  if p_client_id is null or p_clock_in is null then raise exception 'A punch needs an id and a clock-in time'; end if;
  select * into e from public.time_entries where user_id = auth.uid() and client_id = p_client_id;
  existing := found;
  if existing and (e.clock_out is not null or p_clock_out is null) then return e; end if;
  if p_clock_in > now() + interval '2 minutes' or (p_clock_out is not null and p_clock_out > now() + interval '2 minutes') then
    raise exception 'Punch time is in the future';
  end if;
  if p_clock_in < now() - interval '72 hours' then
    raise exception 'Offline punches older than 72 hours must be entered as a correction request';
  end if;
  if p_clock_out is not null and p_clock_out <= p_clock_in then raise exception 'Clock-out must be after clock-in'; end if;
  perform set_config('crew.trusted_punch', 'on', true);
  if existing then
    update public.time_entries set clock_out = p_clock_out, device_clock_out = p_clock_out,
           out_lat = coalesce(p_out_lat, out_lat), out_lng = coalesce(p_out_lng, out_lng)
     where id = e.id returning * into e;
  else
    insert into public.time_entries (user_id, job_id, job_name, clock_in, clock_out, client_id, source,
                                     device_clock_in, device_clock_out, in_lat, in_lng, out_lat, out_lng)
    values (auth.uid(), p_job_id, nullif(left(p_job_name, 200), ''), p_clock_in, p_clock_out, p_client_id, 'Offline',
            p_clock_in, p_clock_out, p_in_lat, p_in_lng, p_out_lat, p_out_lng)
    returning * into e;
  end if;
  perform set_config('crew.trusted_punch', 'off', true);
  if p_meal_status is not null and e.clock_out is not null and e.meal_status = 'Unconfirmed' and e.voided_at is null then
    begin
      e := public.confirm_meal(e.id, p_meal_status, p_meal_start, p_meal_end, true, p_note);
    exception when others then
      -- The punch stays. The meal stays unconfirmed, so the shift is paid in full.
      raise notice 'offline meal not saved: %', sqlerrm;
    end;
  end if;
  return e;
end $$;

create or replace function public.close_shift_offline(
  p_entry uuid, p_clock_out timestamptz,
  p_out_lat double precision default null, p_out_lng double precision default null,
  p_meal_status text default null, p_meal_start timestamptz default null,
  p_meal_end timestamptz default null, p_note text default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare e public.time_entries;
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  select * into e from public.time_entries where id = p_entry and user_id = auth.uid() for update;
  if not found then raise exception 'Punch not found'; end if;
  if e.voided_at is not null then raise exception 'This punch was replaced by a correction and cannot change'; end if;
  if e.clock_out is not null then return e; end if;
  if p_clock_out is null or p_clock_out > now() + interval '2 minutes' then raise exception 'Punch time is in the future'; end if;
  if p_clock_out <= e.clock_in then raise exception 'Clock-out must be after clock-in'; end if;
  if e.clock_in < now() - interval '72 hours' then
    raise exception 'Offline punches older than 72 hours must be entered as a correction request';
  end if;
  perform set_config('crew.trusted_punch', 'on', true);
  update public.time_entries set clock_out = p_clock_out, device_clock_out = p_clock_out,
         out_lat = p_out_lat, out_lng = p_out_lng,
         source = case when source = 'App' then 'Offline' else source end
   where id = e.id returning * into e;
  perform set_config('crew.trusted_punch', 'off', true);
  if p_meal_status is not null and e.meal_status = 'Unconfirmed' then
    begin
      e := public.confirm_meal(e.id, p_meal_status, p_meal_start, p_meal_end, true, p_note);
    exception when others then
      null;
    end;
  end if;
  return e;
end $$;

-- ---------- Toolbox talks and safety forms ----------
create or replace function public.signature_ok(s jsonb) returns boolean
language sql immutable as $$
  select s is not null and octet_length(s::text) between 10 and 20000
    and jsonb_typeof(s) = 'object' and jsonb_typeof(s->'strokes') = 'array'
    and exists (
      select 1 from jsonb_array_elements(s->'strokes') stroke
      where jsonb_typeof(stroke) = 'array' and jsonb_array_length(stroke) >= 2)
$$;

create table if not exists public.toolbox_talks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.jobs on delete cascade,
  talk_date date not null default (now() at time zone 'America/Los_Angeles')::date,
  topic text not null check (length(topic) between 1 and 200),
  hazards text check (hazards is null or length(hazards) <= 4000),
  controls text check (controls is null or length(controls) <= 4000),
  notes text check (notes is null or length(notes) <= 4000),
  conducted_by uuid not null default auth.uid() references public.profiles on delete restrict,
  created_at timestamptz not null default now()
);
create index if not exists toolbox_talks_project on public.toolbox_talks (project_id, talk_date desc);
alter table public.toolbox_talks enable row level security;
drop policy if exists "crew read talks" on public.toolbox_talks;
drop policy if exists "crew start talks" on public.toolbox_talks;
create policy "crew read talks" on public.toolbox_talks for select using (
  conducted_by = auth.uid() or public.crew_on_job(project_id));
create policy "crew start talks" on public.toolbox_talks for insert with check (
  conducted_by = auth.uid() and public.crew_on_job(project_id));

create table if not exists public.toolbox_signatures (
  id uuid primary key default gen_random_uuid(),
  talk_id uuid not null references public.toolbox_talks on delete cascade,
  user_id uuid not null references public.profiles on delete restrict,
  signed_at timestamptz not null default now(),
  signature jsonb not null,
  unique (talk_id, user_id),
  constraint toolbox_signature_shape check (public.signature_ok(signature))
);
create index if not exists toolbox_signatures_talk on public.toolbox_signatures (talk_id);
alter table public.toolbox_signatures enable row level security;
drop policy if exists "read signatures with the talk" on public.toolbox_signatures;
drop policy if exists "sign the talk" on public.toolbox_signatures;
create policy "read signatures with the talk" on public.toolbox_signatures for select using (
  exists (select 1 from public.toolbox_talks t where t.id = talk_id
    and (t.conducted_by = auth.uid() or public.crew_on_job(t.project_id))));
create policy "sign the talk" on public.toolbox_signatures for insert with check (
  public.signature_ok(signature)
  and exists (select 1 from public.profiles p where p.id = user_id and p.role <> 'customer' and p.active)
  and exists (select 1 from public.toolbox_talks t where t.id = talk_id and public.crew_on_job(t.project_id)
    and (user_id = auth.uid() or t.conducted_by = auth.uid())));
-- No update or delete: a signature stays as it was signed.

create table if not exists public.safety_forms (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.jobs on delete set null,
  author_id uuid not null default auth.uid() references public.profiles on delete restrict,
  form_type text not null check (form_type in ('Job hazard analysis','Incident','Near miss','Equipment inspection')),
  form_date date not null default (now() at time zone 'America/Los_Angeles')::date,
  description text not null check (length(description) between 1 and 8000),
  corrective_action text check (corrective_action is null or length(corrective_action) <= 4000),
  signature jsonb not null,
  created_at timestamptz not null default now(),
  constraint safety_form_signature check (public.signature_ok(signature))
);
create index if not exists safety_forms_project on public.safety_forms (project_id, form_date desc);
create index if not exists safety_forms_author on public.safety_forms (author_id, created_at desc);
alter table public.safety_forms enable row level security;
drop policy if exists "author or job lead reads" on public.safety_forms;
drop policy if exists "staff files own form" on public.safety_forms;
create policy "author or job lead reads" on public.safety_forms for select using (
  author_id = auth.uid() or public.is_admin() or public.manages_this_project(project_id));
create policy "staff files own form" on public.safety_forms for insert with check (
  author_id = auth.uid() and public.is_staff() and public.signature_ok(signature)
  and (project_id is null or public.crew_on_job(project_id)));

create or replace function public.on_toolbox_talk() returns trigger
language plpgsql security definer set search_path = public as $$
declare j public.jobs; who text;
begin
  select * into j from public.jobs where id = new.project_id;
  select coalesce(full_name, email) into who from public.profiles where id = new.conducted_by;
  perform public.notify_user(u, 'safety', 'Tailgate talk: ' || j.name, who || ' · ' || new.topic, '/projects/' || j.id || '?tab=safety')
    from unnest(array[j.pm_id, j.super_id]) as u where u is not null and u <> new.conducted_by group by u;
  return null;
end $$;
drop trigger if exists toolbox_talks_notify on public.toolbox_talks;
create trigger toolbox_talks_notify after insert on public.toolbox_talks
  for each row execute function public.on_toolbox_talk();

create or replace function public.on_safety_form() returns trigger
language plpgsql security definer set search_path = public as $$
declare j public.jobs; who text;
begin
  select * into j from public.jobs where id = new.project_id;
  select coalesce(full_name, email) into who from public.profiles where id = new.author_id;
  if j.id is not null then
    perform public.notify_user(u, 'safety', new.form_type || ': ' || j.name, who, '/projects/' || j.id || '?tab=safety')
      from unnest(array[j.pm_id, j.super_id]) as u where u is not null and u <> new.author_id group by u;
  end if;
  if new.form_type in ('Incident','Near miss') then
    perform public.notify_roles(array['admin','executive'], 'safety', new.form_type || ' reported',
      coalesce(j.name, 'No project') || ' · ' || who,
      case when j.id is not null then '/projects/' || j.id::text || '?tab=safety' else '/notifications' end,
      new.author_id);
  end if;
  return null;
end $$;
drop trigger if exists safety_forms_notify on public.safety_forms;
create trigger safety_forms_notify after insert on public.safety_forms
  for each row execute function public.on_safety_form();

-- ---------- Push: hand the notification to Expo when pg_net is available ----------
-- The device token is the credential. No service-role key is stored here.
-- Apple still has to approve the app before a phone can receive the push.
create or replace function public.dispatch_notification_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare tok text; body jsonb;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then return null; end if;
  for tok in select t.token from public.device_tokens t where t.user_id = new.user_id and t.revoked_at is null loop
    body := jsonb_build_object(
      'to', tok, 'title', new.title, 'body', coalesce(new.body, ''), 'sound', 'default',
      'data', jsonb_build_object('link', new.link, 'kind', new.kind));
    begin
      execute 'select net.http_post(url := $1, body := $2, headers := $3)'
        using 'https://exp.host/--/api/v2/push/send', body,
              '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb;
    exception when others then
      update public.notifications set push_error = left(sqlerrm, 300) where id = new.id;
    end;
  end loop;
  if exists (select 1 from public.device_tokens t where t.user_id = new.user_id and t.revoked_at is null) then
    update public.notifications set push_sent_at = coalesce(push_sent_at, now()) where id = new.id and push_error is null;
  end if;
  return null;
end $$;
drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications
  for each row execute function public.dispatch_notification_push();

do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net is not installed (%). Notifications stay in the app until it is.', sqlerrm;
end $$;

-- ---------- Pay and tax documents follow worker class ----------
-- Drop the doc_type checks by name pattern, then add the wider list.
do $$
declare r record;
begin
  for r in
    select con.conrelid, con.conname from pg_constraint con
    where con.conrelid in ('public.payroll_import_batches'::regclass, 'public.payroll_documents'::regclass)
      and con.contype = 'c' and pg_get_constraintdef(con.oid) like '%Pay stub%'
      and pg_get_constraintdef(con.oid) not like '%pay_period%'
  loop
    execute format('alter table %s drop constraint %I', r.conrelid::regclass, r.conname);
  end loop;
end $$;
alter table public.payroll_import_batches add constraint payroll_batches_doc_type_check
  check (doc_type in ('Pay stub','W-2','W-2c','W-4','1099-NEC','W-9'));
alter table public.payroll_documents add constraint payroll_documents_doc_type_check
  check (doc_type in ('Pay stub','W-2','W-2c','W-4','1099-NEC','W-9'));

do $$
declare r record;
begin
  for r in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.document_consents'::regclass and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%Electronic W-2%'
  loop
    execute format('alter table public.document_consents drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.document_consents add constraint document_consents_type_check
  check (consent_type in ('Electronic W-2','Electronic pay statements','Electronic 1099','Location at punch'));

drop policy if exists "own published or officer" on public.payroll_documents;
create policy "own published or officer" on public.payroll_documents for select using (
  (employee_id = auth.uid() and status = 'Published'
    and public.my_access() in ('staff','former')
    and public.payroll_doc_matches(auth.uid(), doc_type))
  or public.is_payroll_officer());

drop policy if exists "payroll docs read" on storage.objects;
create policy "payroll docs read" on storage.objects for select to authenticated using (
  bucket_id = 'payroll-docs' and exists (
    select 1 from public.payroll_documents d where d.storage_path = name
      and ((d.employee_id = auth.uid() and d.status = 'Published'
            and public.my_access() in ('staff','former')
            and public.payroll_doc_matches(auth.uid(), d.doc_type))
        or public.is_payroll_officer())));

create or replace function public.publish_payroll_batch(p_batch uuid) returns public.payroll_import_batches
language plpgsql security definer set search_path = public as $$
declare b public.payroll_import_batches; d record; bad int;
begin
  if not (public.is_admin() and public.is_aal2()) then raise exception 'Two-factor administrator sign-in required'; end if;
  select * into b from public.payroll_import_batches where id = p_batch for update;
  if b.status <> 'Finance approved' then raise exception 'Finance must approve the batch first'; end if;
  select count(*) into bad from public.payroll_documents doc
    where doc.batch_id = p_batch and doc.status = 'Pending'
      and (doc.employee_id is null or not public.payroll_doc_matches(doc.employee_id, doc.doc_type));
  if bad > 0 then raise exception '% document(s) do not match that person''s tax status', bad; end if;
  for d in update public.payroll_documents set status = 'Published', published_at = now()
             where batch_id = p_batch and status = 'Pending' returning id, employee_id, doc_type loop
    insert into public.document_events (document_id, user_id, event) values (d.id, auth.uid(), 'Published');
    perform public.notify_user(d.employee_id, 'payroll',
      case when d.doc_type = 'Pay stub' then 'Your pay statement is ready' else 'Your ' || d.doc_type || ' is ready' end,
      'Open Rosenex Crew to view it.', '/pay');
  end loop;
  update public.payroll_import_batches set status = 'Published', published_by = auth.uid(), published_at = now()
   where id = p_batch returning * into b;
  return b;
end $$;

create or replace function public.log_document_event(p_doc uuid, p_event text, p_device text default null) returns void
language plpgsql security definer set search_path = public as $$
declare d public.payroll_documents;
begin
  if p_event not in ('Viewed','Downloaded','Printed','Shared','Paper requested') then raise exception 'Unknown event'; end if;
  if public.my_access() not in ('staff','former') then raise exception 'Not allowed'; end if;
  select * into d from public.payroll_documents where id = p_doc;
  if not found or d.status <> 'Published' or d.employee_id <> auth.uid() then raise exception 'Not allowed'; end if;
  if not public.payroll_doc_matches(auth.uid(), d.doc_type) then raise exception 'Not allowed'; end if;
  insert into public.document_events (document_id, user_id, event, device) values (p_doc, auth.uid(), p_event, left(p_device, 200));
  if p_event = 'Paper requested' then
    perform public.notify_roles(array['finance','admin'], 'payroll', 'Paper copy requested',
      (select full_name from public.profiles where id = auth.uid()) || ' asked for a paper ' || d.doc_type, '/office/payroll');
  end if;
end $$;

-- Former employees keep their documents and lose the rest of the app.
drop policy if exists "read own or reviewer" on public.time_entries;
create policy "read own or reviewer" on public.time_entries for select
  using ((user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(user_id));
drop policy if exists "own or reviewer read" on public.timesheets;
create policy "own or reviewer read" on public.timesheets for select
  using ((user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(user_id));
drop policy if exists "own or reviewer read" on public.time_corrections;
create policy "own or reviewer read" on public.time_corrections for select
  using ((user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(user_id));
drop policy if exists "own or reviewer read" on public.break_entries;
create policy "own or reviewer read" on public.break_entries for select
  using ((user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(user_id));

-- ---------- Daily report review, photo notes ----------
alter table public.project_files add column if not exists description text
  check (description is null or length(description) <= 500);

create or replace function public.review_daily_report(p_id uuid, p_status text, p_note text default null)
returns public.daily_reports
language plpgsql security definer set search_path = public as $$
declare r public.daily_reports;
begin
  if p_status not in ('Reviewed','Returned') then raise exception 'Mark the report reviewed or returned'; end if;
  select * into r from public.daily_reports where id = p_id for update;
  if not found then raise exception 'Report not found'; end if;
  if r.author_id = auth.uid() then raise exception 'You cannot review your own report'; end if;
  if not (public.manages_this_project(r.project_id) or public.is_admin()) then raise exception 'Not allowed'; end if;
  if p_status = 'Returned' and coalesce(trim(p_note), '') = '' then raise exception 'Say what needs to change'; end if;
  update public.daily_reports set status = p_status, reviewed_by = auth.uid(), reviewed_at = now(),
         review_note = nullif(trim(p_note), '')
   where id = p_id returning * into r;
  perform public.notify_user(r.author_id, 'report',
    case when p_status = 'Reviewed' then 'Daily report reviewed' else 'Daily report sent back' end,
    coalesce(r.review_note, 'Open the report in Rosenex Crew.'), '/reports');
  return r;
end $$;

-- ---------- Audit ----------
do $$
declare t text;
begin
  foreach t in array array['toolbox_talks','toolbox_signatures','safety_forms'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- ---------- Grants ----------
grant execute on function public.on_scheduled_job(uuid), public.manages_this_project(uuid), public.crew_on_job(uuid),
  public.my_schedule(date, date), public.my_job_sites(), public.signature_ok(jsonb),
  public.my_access(), public.payroll_doc_matches(uuid, text), public.disable_account(uuid),
  public.review_daily_report(uuid, text, text),
  public.record_offline_shift(uuid, uuid, timestamptz, timestamptz, double precision, double precision, double precision, double precision, text, text, timestamptz, timestamptz, text),
  public.close_shift_offline(uuid, timestamptz, double precision, double precision, text, timestamptz, timestamptz, text)
  to authenticated;
grant select, insert on public.toolbox_talks, public.toolbox_signatures, public.safety_forms to authenticated;
