-- Rosenex Phase 2: projects, project team, tasks, daily reports, project files.
-- Run once in Supabase after 0002. Jobs become projects; the time clock keeps working.

begin;

-- ============ Projects (extends jobs) ============
alter table public.jobs
  add column if not exists job_no text,
  add column if not exists client text,
  add column if not exists description text,
  add column if not exists status text not null default 'Active',
  add column if not exists pm_id uuid references public.profiles on delete set null,
  add column if not exists super_id uuid references public.profiles on delete set null,
  add column if not exists contract_value numeric,
  add column if not exists budget numeric,
  add column if not exists start_date date,
  add column if not exists end_date date,
  add column if not exists prevailing_wage boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();
update public.jobs set status = case when active then 'Active' else 'Closed' end where status = 'Active' and not active;
alter table public.jobs drop constraint if exists jobs_status_check;
alter table public.jobs add constraint jobs_status_check
  check (status in ('Pre-construction','Active','On hold','Complete','Closed'));

-- Crews can clock into Pre-construction and Active projects.
create or replace function public.jobs_before_write() returns trigger
language plpgsql as $$
begin
  new.active := new.status in ('Pre-construction','Active');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists jobs_before_write on public.jobs;
create trigger jobs_before_write before insert or update on public.jobs
  for each row execute function public.jobs_before_write();

create table if not exists public.project_members (
  project_id uuid not null references public.jobs on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role text not null default 'Crew',
  added_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
alter table public.project_members enable row level security;

create or replace function public.is_project_member(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() and (
    exists (select 1 from public.project_members where project_id = pid and user_id = auth.uid())
    or exists (select 1 from public.jobs where id = pid and auth.uid() in (pm_id, super_id)))
$$;
create or replace function public.can_see_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_office() or public.is_project_member(pid)
$$;
-- PMs and supers run their own projects; executives/admins run all.
create or replace function public.can_manage_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (public.is_staff() and exists (
    select 1 from public.jobs where id = pid and auth.uid() in (pm_id, super_id)))
    or public.has_role(array['project_manager'])
$$;

drop policy if exists "staff read" on public.jobs;
drop policy if exists "office write" on public.jobs;
drop policy if exists "office or team read" on public.jobs;
create policy "office or team read" on public.jobs for select using (public.can_see_project(id));
create policy "office write" on public.jobs for all using (public.is_office()) with check (public.is_office());

drop policy if exists "team read" on public.project_members;
drop policy if exists "managers write" on public.project_members;
create policy "team read" on public.project_members for select using (public.can_see_project(project_id));
create policy "managers write" on public.project_members for all
  using (public.can_manage_project(project_id)) with check (public.can_manage_project(project_id));

-- Time clock: every staff member can pick any open project, without seeing project financials.
create or replace function public.clock_jobs() returns table (id uuid, name text, location text, job_no text)
language sql stable security definer set search_path = public as $$
  select j.id, j.name, j.location, j.job_no from public.jobs j
  where j.active and public.is_staff() order by j.name
$$;
grant execute on function public.clock_jobs() to authenticated;

create or replace function public.on_member_added() returns trigger
language plpgsql security definer set search_path = public as $$
declare pname text;
begin
  select name into pname from public.jobs where id = new.project_id;
  if new.user_id is distinct from auth.uid() then
    perform public.notify_user(new.user_id, 'project', 'Added to project: ' || pname, 'Role: ' || new.role, '/projects/' || new.project_id);
  end if;
  return null;
end $$;
drop trigger if exists project_members_notify on public.project_members;
create trigger project_members_notify after insert on public.project_members
  for each row execute function public.on_member_added();

-- ============ Tasks ============
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.jobs on delete cascade,
  title text not null check (length(title) between 1 and 200),
  description text,
  assignee_id uuid references public.profiles on delete set null,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  due_date date,
  priority text not null default 'Normal' check (priority in ('Low','Normal','High','Urgent')),
  status text not null default 'To do' check (status in ('To do','In progress','Blocked','Done')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_assignee on public.tasks (assignee_id, status);
create index if not exists tasks_project on public.tasks (project_id, status);
alter table public.tasks enable row level security;

create or replace function public.can_see_task(t public.tasks) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_office() or (public.is_staff() and (t.assignee_id = auth.uid() or t.created_by = auth.uid()
    or (t.project_id is not null and public.is_project_member(t.project_id))))
$$;

drop policy if exists "read visible" on public.tasks;
drop policy if exists "create" on public.tasks;
drop policy if exists "update" on public.tasks;
drop policy if exists "delete" on public.tasks;
create policy "read visible" on public.tasks for select using (public.can_see_task(tasks));
-- Office staff create any task; field staff create tasks on their own projects (or for themselves).
create policy "create" on public.tasks for insert with check (
  created_by = auth.uid() and (public.is_office() or (public.is_staff() and
    ((project_id is not null and public.is_project_member(project_id)) or (project_id is null and assignee_id = auth.uid())))));
create policy "update" on public.tasks for update using (public.can_see_task(tasks)) with check (public.can_see_task(tasks));
create policy "delete" on public.tasks for delete using (public.is_office() or created_by = auth.uid());

-- Field staff may only move their own tasks along; only the office or the creator edits the rest.
create or replace function public.tasks_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.status = 'Done' and (tg_op = 'INSERT' or old.status <> 'Done') then new.completed_at := now(); end if;
  if new.status <> 'Done' then new.completed_at := null; end if;
  if tg_op = 'UPDATE' and not public.is_office() and old.created_by is distinct from auth.uid() then
    if (new.title, new.description, new.assignee_id, new.due_date, new.priority, new.project_id, new.created_by)
       is distinct from (old.title, old.description, old.assignee_id, old.due_date, old.priority, old.project_id, old.created_by) then
      raise exception 'Only the office or the person who created this task can change its details';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tasks_before_write on public.tasks;
create trigger tasks_before_write before insert or update on public.tasks
  for each row execute function public.tasks_before_write();

create or replace function public.on_task_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare link text := '/tasks/' || new.id; pname text;
begin
  select name into pname from public.jobs where id = new.project_id;
  if new.assignee_id is not null and new.assignee_id is distinct from auth.uid()
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    perform public.notify_user(new.assignee_id, 'task', 'Task assigned to you: ' || new.title,
      concat_ws(' · ', pname, case when new.due_date is not null then 'due ' || to_char(new.due_date, 'Mon DD') end, new.priority), link);
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status and new.created_by is not null
     and new.created_by is distinct from auth.uid() and new.status in ('Done','Blocked') then
    perform public.notify_user(new.created_by, 'task', 'Task ' || lower(new.status) || ': ' || new.title, pname, link);
  end if;
  return null;
end $$;
drop trigger if exists tasks_notify on public.tasks;
create trigger tasks_notify after insert or update on public.tasks
  for each row execute function public.on_task_change();

create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
alter table public.task_comments enable row level security;
drop policy if exists "read with task" on public.task_comments;
drop policy if exists "write with task" on public.task_comments;
create policy "read with task" on public.task_comments for select
  using (exists (select 1 from public.tasks t where t.id = task_id));
create policy "write with task" on public.task_comments for insert
  with check (author_id = auth.uid() and exists (select 1 from public.tasks t where t.id = task_id));

create or replace function public.on_task_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id = new.task_id;
  perform public.notify_user(u, 'task', 'Comment on task: ' || t.title, new.body, '/tasks/' || t.id)
    from unnest(array[t.assignee_id, t.created_by]) as u where u is not null and u <> new.author_id group by u;
  return null;
end $$;
drop trigger if exists task_comments_notify on public.task_comments;
create trigger task_comments_notify after insert on public.task_comments
  for each row execute function public.on_task_comment();

-- ============ Daily reports ============
create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.jobs on delete cascade,
  report_date date not null default (now() at time zone 'America/Los_Angeles')::date,
  author_id uuid not null default auth.uid() references public.profiles on delete set null,
  weather text,
  crew_count integer check (crew_count between 0 and 500),
  crew_hours numeric check (crew_hours between 0 and 5000),
  work_performed text not null check (length(work_performed) between 1 and 8000),
  equipment text, materials text, delays text, safety text, visitors text,
  created_at timestamptz not null default now()
);
create index if not exists daily_reports_project on public.daily_reports (project_id, report_date desc);
alter table public.daily_reports enable row level security;
drop policy if exists "team read" on public.daily_reports;
drop policy if exists "team write" on public.daily_reports;
drop policy if exists "author or office edit" on public.daily_reports;
drop policy if exists "office delete" on public.daily_reports;
create policy "team read" on public.daily_reports for select using (public.can_see_project(project_id));
create policy "team write" on public.daily_reports for insert with check (author_id = auth.uid() and public.can_see_project(project_id));
create policy "author or office edit" on public.daily_reports for update
  using (public.is_office() or (author_id = auth.uid() and created_at > now() - interval '24 hours'))
  with check (public.can_see_project(project_id));
create policy "office delete" on public.daily_reports for delete using (public.is_admin());

create or replace function public.on_daily_report() returns trigger
language plpgsql security definer set search_path = public as $$
declare j public.jobs; who text;
begin
  select * into j from public.jobs where id = new.project_id;
  select coalesce(full_name, email) into who from public.profiles where id = new.author_id;
  perform public.notify_user(u, 'report', 'Daily report: ' || j.name || ', ' || to_char(new.report_date, 'Mon DD'),
      who || ': ' || new.work_performed, '/projects/' || j.id || '/reports/' || new.id)
    from unnest(array[j.pm_id, j.super_id]) as u where u is not null and u <> new.author_id group by u;
  return null;
end $$;
drop trigger if exists daily_reports_notify on public.daily_reports;
create trigger daily_reports_notify after insert on public.daily_reports
  for each row execute function public.on_daily_report();

-- ============ Project files (plans, specs, contracts, photos) ============
insert into storage.buckets (id, name, public) values ('project-files', 'project-files', false) on conflict do nothing;

create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.jobs on delete cascade,
  daily_report_id uuid references public.daily_reports on delete set null,
  task_id uuid references public.tasks on delete set null,
  path text not null unique,
  name text not null,
  size bigint,
  category text not null default 'Other'
    check (category in ('Plans','Specs','Contract','Submittal','RFI','Change order','Permit','Photo','Daily report','Other')),
  uploaded_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists project_files_project on public.project_files (project_id, created_at desc);
alter table public.project_files enable row level security;
drop policy if exists "team read" on public.project_files;
drop policy if exists "team upload" on public.project_files;
drop policy if exists "uploader or office delete" on public.project_files;
create policy "team read" on public.project_files for select using (public.can_see_project(project_id));
create policy "team upload" on public.project_files for insert
  with check (uploaded_by = auth.uid() and public.can_see_project(project_id) and path like project_id::text || '/%');
create policy "uploader or office delete" on public.project_files for delete
  using (public.is_office() or uploaded_by = auth.uid());

-- Storage paths: <project_id>/<anything>. path_project returns null (never errors) for other path shapes,
-- so these policies can't break uploads to other buckets.
create or replace function public.path_project(p text) returns uuid
language sql immutable set search_path = public as $$
  select case when split_part(p, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p, '/', 1)::uuid end
$$;
drop policy if exists "project files read" on storage.objects;
drop policy if exists "project files upload" on storage.objects;
drop policy if exists "project files delete" on storage.objects;
create policy "project files read" on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and public.can_see_project(public.path_project(name)));
create policy "project files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and public.can_see_project(public.path_project(name)));
create policy "project files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and (public.is_office() or owner = auth.uid()));

-- ============ Audit ============
do $$
declare t text;
begin
  foreach t in array array['project_members','tasks','daily_reports','project_files'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
  end loop;
end $$;
create trigger audit_tasks after insert or update or delete on public.tasks for each row execute function public.audit_row();
create trigger audit_daily_reports after update or delete on public.daily_reports for each row execute function public.audit_row();
create trigger audit_project_files after delete on public.project_files for each row execute function public.audit_row();

-- ============ Grants ============
grant select, insert, update, delete on public.project_members, public.tasks, public.task_comments, public.daily_reports, public.project_files to authenticated;
grant execute on function public.is_project_member(uuid), public.can_see_project(uuid), public.can_manage_project(uuid) to authenticated;

commit;
