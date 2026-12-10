-- Rosenex Phase 1: roles, staff invitations, inquiries pipeline, notifications, audit log.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run on top of 0001_init.sql.

begin;

-- ============ Roles ============
-- admin: system owner. executive: CEO / management. project_manager, finance: office staff.
-- employee: field crew. customer: outside users of the bid portal.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('customer','employee','project_manager','finance','executive','admin'));

alter table public.profiles
  add column if not exists active boolean not null default true,
  add column if not exists title text,
  add column if not exists trade text,
  add column if not exists hire_date date,
  add column if not exists emergency_contact text,
  add column if not exists emergency_phone text,
  add column if not exists staff_notes text;

-- Inactive accounts have no role at all as far as security is concerned.
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;
create or replace function public.has_role(roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = any(roles) from public.profiles where id = auth.uid() and active), false)
$$;
-- Full control (people, roles, settings): admin and executive.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(array['admin','executive'])
$$;
-- Office staff: estimating, inquiries, crew time reporting.
create or replace function public.is_office() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(array['admin','executive','project_manager','finance'])
$$;
-- Anyone who works for Rosenex.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(array['admin','executive','project_manager','finance','employee'])
$$;

-- Only admins change role/active/HR fields; nobody removes their own admin access.
create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and (
       new.role is distinct from old.role or new.active is distinct from old.active or
       new.title is distinct from old.title or new.trade is distinct from old.trade or
       new.hire_date is distinct from old.hire_date or new.staff_notes is distinct from old.staff_notes or
       new.email is distinct from old.email) then
    raise exception 'Only an administrator can change this';
  end if;
  if new.id = auth.uid() and old.role in ('admin','executive') and (new.role not in ('admin','executive') or not new.active) then
    raise exception 'You cannot remove your own administrator access';
  end if;
  return new;
end $$;

-- Staff can see each other (directory); customers only see themselves.
drop policy if exists "read own or admin" on public.profiles;
create policy "read own, staff directory, office reads all" on public.profiles for select
  using (id = auth.uid() or public.is_office() or (public.is_staff() and role <> 'customer'));

-- ============ Staff invitations ============
create table if not exists public.staff_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  role text not null check (role in ('employee','project_manager','finance','executive','admin')),
  full_name text, title text,
  invited_by uuid default auth.uid() references public.profiles on delete set null,
  accepted_at timestamptz,
  accepted_user uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists staff_invites_open_email on public.staff_invites (lower(email)) where accepted_at is null;
alter table public.staff_invites enable row level security;
drop policy if exists "admin all" on public.staff_invites;
create policy "admin all" on public.staff_invites for all using (public.is_admin()) with check (public.is_admin());

-- New sign-ups: first account is admin; an open invitation sets the staff role; everyone else is a customer.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.staff_invites;
begin
  select * into inv from public.staff_invites
    where lower(email) = lower(new.email) and accepted_at is null order by created_at desc limit 1;
  insert into public.profiles (id, email, full_name, company, phone, role, title)
  values (
    new.id, new.email,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), inv.full_name),
    case when inv.id is not null then 'Rosenex' else new.raw_user_meta_data->>'company' end,
    new.raw_user_meta_data->>'phone',
    case when not exists (select 1 from public.profiles) then 'admin'
         when inv.id is not null then inv.role
         else 'customer' end,
    inv.title
  );
  if inv.id is not null then
    update public.staff_invites set accepted_at = now(), accepted_user = new.id where id = inv.id;
  end if;
  return new;
end $$;

-- An invite for someone who already has an account upgrades that account right away.
create or replace function public.apply_invite_to_existing() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select id into uid from public.profiles where lower(email) = lower(new.email);
  if uid is not null then
    update public.profiles set role = new.role, active = true,
      title = coalesce(new.title, title), full_name = coalesce(full_name, new.full_name)
      where id = uid;
    new.accepted_at := now(); new.accepted_user := uid;
  end if;
  return new;
end $$;
drop trigger if exists staff_invite_existing on public.staff_invites;
create trigger staff_invite_existing before insert on public.staff_invites
  for each row execute function public.apply_invite_to_existing();

-- ============ Notifications ============
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null default 'info',
  title text not null, body text, link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_unread on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "read own" on public.notifications;
drop policy if exists "mark own read" on public.notifications;
drop policy if exists "delete own" on public.notifications;
create policy "read own" on public.notifications for select using (user_id = auth.uid());
create policy "mark own read" on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own" on public.notifications for delete using (user_id = auth.uid());
-- No insert policy: notifications are only created by the functions below.

create or replace function public.notify_user(uid uuid, p_kind text, p_title text, p_body text, p_link text) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, title, body, link)
  select uid, p_kind, p_title, left(p_body, 500), p_link where uid is not null
$$;
create or replace function public.notify_roles(roles text[], p_kind text, p_title text, p_body text, p_link text, skip uuid default null) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, title, body, link)
  select id, p_kind, p_title, left(p_body, 500), p_link from public.profiles
  where role = any(roles) and active and id is distinct from skip
$$;
revoke execute on function public.notify_user(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_roles(text[], text, text, text, text, uuid) from public, anon, authenticated;

-- ============ Inquiries (website, app, phone, email, referral) ============
alter table public.leads drop constraint if exists leads_status_check;
update public.leads set status = 'Qualified' where status = 'Converted';
alter table public.leads add constraint leads_status_check
  check (status in ('New','Contacted','Qualified','Quoting','Won','Lost','Closed'));
alter table public.leads
  add column if not exists source text not null default 'Website',
  add column if not exists location text,
  add column if not exists bid_due date,
  add column if not exists estimated_value numeric,
  add column if not exists priority text not null default 'Normal',
  add column if not exists assigned_to uuid references public.profiles on delete set null,
  add column if not exists follow_up date,
  add column if not exists bid_id uuid references public.bids on delete set null,
  add column if not exists submitter_ip text,
  add column if not exists updated_at timestamptz not null default now();
alter table public.leads drop constraint if exists leads_priority_check;
alter table public.leads add constraint leads_priority_check check (priority in ('Low','Normal','High','Urgent'));
alter table public.leads drop constraint if exists leads_source_check;
alter table public.leads add constraint leads_source_check
  check (source in ('Website','rosenex.co','App','Phone','Email','Referral','Plan room','Other'));

-- Public submissions go through this function only (rate-limited, validated).
drop policy if exists "anyone can submit" on public.leads;
revoke insert on public.leads from anon;
drop policy if exists "admin reads" on public.leads;
drop policy if exists "admin updates" on public.leads;
drop policy if exists "admin deletes" on public.leads;
create policy "office reads" on public.leads for select using (public.is_office());
create policy "office creates" on public.leads for insert with check (public.is_office());
create policy "office updates" on public.leads for update using (public.is_office()) with check (public.is_office());
create policy "admin deletes" on public.leads for delete using (public.is_admin());

create or replace function public.submit_inquiry(
  p_first_name text, p_last_name text, p_email text, p_phone text, p_organization text,
  p_project_type text, p_description text, p_location text default null, p_source text default 'Website', p_ip text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid; recent int;
begin
  p_first_name := btrim(coalesce(p_first_name, '')); p_last_name := btrim(coalesce(p_last_name, ''));
  p_email := lower(btrim(coalesce(p_email, ''))); p_description := btrim(coalesce(p_description, ''));
  if p_first_name = '' or p_last_name = '' or p_description = '' then raise exception 'missing_fields'; end if;
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;
  if length(p_description) > 5000 or length(p_first_name) > 100 or length(p_last_name) > 100 then raise exception 'too_long'; end if;
  if p_source not in ('Website','rosenex.co','App') then p_source := 'Website'; end if;
  select count(*) into recent from public.leads
    where created_at > now() - interval '1 hour'
      and (lower(email) = p_email or (p_ip is not null and submitter_ip = p_ip));
  if recent >= 5 then raise exception 'rate_limited'; end if;
  insert into public.leads (first_name, last_name, email, phone, organization, project_type, description, location, source, submitter_ip)
  values (p_first_name, p_last_name, p_email, nullif(btrim(p_phone), ''), nullif(btrim(p_organization), ''),
          nullif(btrim(p_project_type), ''), p_description, nullif(btrim(p_location), ''), p_source, p_ip)
  returning id into new_id;
  return new_id;
end $$;
grant execute on function public.submit_inquiry(text, text, text, text, text, text, text, text, text, text) to anon, authenticated;

-- Notes and history on each inquiry.
create table if not exists public.lead_activity (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads on delete cascade,
  author_id uuid default auth.uid() references public.profiles on delete set null,
  kind text not null default 'note' check (kind in ('note','call','email','meeting','status','assign','system')),
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists lead_activity_lead on public.lead_activity (lead_id, created_at desc);
alter table public.lead_activity enable row level security;
drop policy if exists "office read" on public.lead_activity;
drop policy if exists "office write notes" on public.lead_activity;
create policy "office read" on public.lead_activity for select using (public.is_office());
create policy "office write notes" on public.lead_activity for insert
  with check (public.is_office() and author_id = auth.uid() and kind in ('note','call','email','meeting'));

create or replace function public.on_lead_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; link text := '/office/inquiries/' || new.id;
begin
  if tg_op = 'INSERT' then
    perform public.notify_roles(array['admin','executive','project_manager'], 'inquiry',
      'New inquiry: ' || new.first_name || ' ' || new.last_name || coalesce(' (' || new.organization || ')', ''),
      coalesce(new.project_type || ': ', '') || new.description, link, auth.uid());
    insert into public.lead_activity (lead_id, author_id, kind, body)
      values (new.id, auth.uid(), 'system', 'Inquiry received from ' || new.source);
    return new;
  end if;
  new.updated_at := now();
  if new.status is distinct from old.status then
    insert into public.lead_activity (lead_id, author_id, kind, body)
      values (new.id, auth.uid(), 'status', 'Status changed from ' || old.status || ' to ' || new.status);
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    select coalesce(full_name, email) into who from public.profiles where id = new.assigned_to;
    insert into public.lead_activity (lead_id, author_id, kind, body)
      values (new.id, auth.uid(), 'assign', coalesce('Assigned to ' || who, 'Unassigned'));
    if new.assigned_to is distinct from auth.uid() then
      perform public.notify_user(new.assigned_to, 'assign',
        'Inquiry assigned to you: ' || new.first_name || ' ' || new.last_name, new.description, link);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists leads_after_insert on public.leads;
drop trigger if exists leads_before_update on public.leads;
create trigger leads_after_insert after insert on public.leads for each row execute function public.on_lead_change();
create trigger leads_before_update before update on public.leads for each row execute function public.on_lead_change();

-- ============ Office access to bids, requests, jobs, time ============
drop policy if exists "admin all" on public.bids;
drop policy if exists "office all" on public.bids;
create policy "office all" on public.bids for all using (public.is_office()) with check (public.is_office());

drop policy if exists "read own or admin" on public.bid_requests;
drop policy if exists "update own or admin" on public.bid_requests;
create policy "read own or office" on public.bid_requests for select using (customer_id = auth.uid() or public.is_office());
create policy "update own or office" on public.bid_requests for update using (customer_id = auth.uid() or public.is_office());

create or replace function public.guard_request_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if public.is_office() then return new; end if;
  if (new.project_name, new.agency, new.location, new.project_type, new.bid_due, new.description, new.plans_url,
      new.bond_required, new.prevailing_wage, new.quote_amount, new.response, new.bid_id, new.customer_id)
     is distinct from
     (old.project_name, old.agency, old.location, old.project_type, old.bid_due, old.description, old.plans_url,
      old.bond_required, old.prevailing_wage, old.quote_amount, old.response, old.bid_id, old.customer_id) then
    raise exception 'Only Rosenex can edit this request';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'Quote sent' and new.status = 'Accepted') or
       (old.status in ('Received','Reviewing','Quote sent') and new.status = 'Withdrawn')) then
    raise exception 'Status change not allowed';
  end if;
  return new;
end $$;

create or replace function public.on_request_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare link text := '/office/requests/' || new.id;
begin
  if tg_op = 'INSERT' then
    perform public.notify_roles(array['admin','executive','project_manager'], 'request',
      'New portal bid request: ' || new.project_name, coalesce(new.agency || ': ', '') || coalesce(new.description, ''), link, new.customer_id);
  elsif new.status is distinct from old.status then
    if auth.uid() = new.customer_id then
      perform public.notify_roles(array['admin','executive','project_manager'], 'request',
        'Customer ' || lower(new.status) || ': ' || new.project_name, null, link, new.customer_id);
    else
      perform public.notify_user(new.customer_id, 'request',
        'Update on ' || new.project_name || ': ' || new.status,
        case when new.status = 'Quote sent' and new.quote_amount is not null
             then 'Quote: $' || to_char(new.quote_amount, 'FM999,999,999,990.00') || '. Open your request to review and accept.' else new.response end,
        '/portal/requests/' || new.id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists bid_requests_notify on public.bid_requests;
create trigger bid_requests_notify after insert or update on public.bid_requests
  for each row execute function public.on_request_change();

drop policy if exists "staff read" on public.jobs;
drop policy if exists "admin write" on public.jobs;
create policy "staff read" on public.jobs for select using (public.is_staff());
create policy "office write" on public.jobs for all using (public.is_office()) with check (public.is_office());

drop policy if exists "read own or admin" on public.time_entries;
create policy "read own or office" on public.time_entries for select using (user_id = auth.uid() or public.is_office());

-- Office staff can open plans customers upload.
drop policy if exists "read own folder or admin" on storage.objects;
drop policy if exists "read own folder or office" on storage.objects;
create policy "read own folder or office" on storage.objects for select to authenticated
  using (bucket_id = 'plans' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_office()));

-- Announcements notify all staff.
create or replace function public.on_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_roles(array['admin','executive','project_manager','finance','employee'], 'board',
    'Company board: ' || new.title, new.body, '/board', new.author_id);
  return null;
end $$;
drop trigger if exists announcements_notify on public.announcements;
create trigger announcements_notify after insert on public.announcements
  for each row execute function public.on_announcement();

-- Tell people when their access changes.
create or replace function public.on_profile_access_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    perform public.notify_user(new.id, 'access', 'Your access was updated',
      'You now have ' || replace(new.role, '_', ' ') || ' access to the Rosenex app.', '/');
  end if;
  return null;
end $$;
drop trigger if exists profiles_access_notify on public.profiles;
create trigger profiles_access_notify after update on public.profiles
  for each row execute function public.on_profile_access_change();

-- ============ Audit log ============
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  table_name text not null,
  row_id text,
  changes jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_created on public.audit_log (created_at desc);
alter table public.audit_log enable row level security;
drop policy if exists "admin reads" on public.audit_log;
create policy "admin reads" on public.audit_log for select using (public.is_admin());

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; diff jsonb := '{}'::jsonb; k text;
begin
  if tg_op = 'INSERT' then
    n := to_jsonb(new);
    insert into public.audit_log (actor_id, action, table_name, row_id, changes)
      values (auth.uid(), 'create', tg_table_name, n->>'id', n - 'items' - 'checklist' - 'addenda');
    return null;
  elsif tg_op = 'DELETE' then
    o := to_jsonb(old);
    insert into public.audit_log (actor_id, action, table_name, row_id, changes)
      values (auth.uid(), 'delete', tg_table_name, o->>'id', o - 'items' - 'checklist' - 'addenda');
    return null;
  end if;
  o := to_jsonb(old); n := to_jsonb(new);
  for k in select jsonb_object_keys(n) loop
    if k not in ('updated_at') and (o->k) is distinct from (n->k) then
      diff := diff || jsonb_build_object(k, case when k in ('items','checklist','addenda') then '"(edited)"'::jsonb
                                                 else jsonb_build_object('from', o->k, 'to', n->k) end);
    end if;
  end loop;
  if diff <> '{}'::jsonb then
    insert into public.audit_log (actor_id, action, table_name, row_id, changes)
      values (auth.uid(), 'update', tg_table_name, n->>'id', diff);
  end if;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','staff_invites','leads','bid_requests','bids','jobs','time_entries','announcements'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- Time clock punches are audited on update/delete only (inserts are routine).
drop trigger if exists audit_time_entries on public.time_entries;
create trigger audit_time_entries after update or delete on public.time_entries
  for each row when (public.is_admin()) execute function public.audit_row();

-- ============ Grants ============
grant select, insert, update, delete on public.staff_invites, public.notifications, public.lead_activity to authenticated;
grant select on public.audit_log to authenticated;
grant execute on function public.my_role(), public.is_admin(), public.is_staff(), public.is_office(), public.has_role(text[]) to anon, authenticated;

commit;
