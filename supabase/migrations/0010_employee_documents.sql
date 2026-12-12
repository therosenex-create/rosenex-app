-- =====================================================================
-- Employee documents the person uploads themselves
-- =====================================================================
-- Numbered 0010 so it sorts after 0009_telephone_comms.sql (PR 5).
-- It does not read or change that migration. It depends on 0008
-- (my_access, is_staff, payroll_doc_matches). Safe to re-run.
-- Do not apply this to production from the app repo. Rosenex reviews it
-- and runs it. This file does not use a service-role key.
--
-- Pay and tax files stay in payroll_documents. QuickBooks Online Payroll
-- remains the record, and nothing here calculates pay. This table is only
-- for documents the employee brings: a certification, an identification
-- document, or a form. A correction does not edit the file. The employee
-- uploads a new row that points at the one it replaces. The office accepts
-- it, and the earlier row is withdrawn.
-- =====================================================================

create or replace function public.employee_doc_filename(p text) returns text
language sql immutable as $$
  select coalesce(
    nullif(left(regexp_replace(regexp_replace(btrim(coalesce(p, '')), '[^A-Za-z0-9._-]', '_', 'g'), '^\.+', ''), 120), ''),
    'document')
$$;

create or replace function public.looks_like_ssn(p text) returns boolean
language sql immutable as $$
  select btrim(coalesce(p, '')) ~ '^[0-9]{3}-?[0-9]{2}-?[0-9]{4}$'
$$;

create table if not exists public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles on delete restrict,
  category text not null check (category in ('Certification','Identification','Form')),
  name text not null check (length(btrim(name)) between 1 and 200),
  issuer text check (issuer is null or length(issuer) <= 200),
  document_number text check (document_number is null or length(document_number) <= 80),
  issued_on date,
  expires_on date,
  storage_path text not null unique,
  file_name text not null check (length(file_name) between 1 and 120),
  status text not null default 'Submitted'
    check (status in ('Submitted','Accepted','Needs replacement','Withdrawn')),
  replaces_id uuid references public.employee_documents on delete restrict,
  review_note text check (review_note is null or length(review_note) <= 1000),
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  reminder_stage integer not null default 999,
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_on is null or issued_on is null or expires_on >= issued_on),
  check (replaces_id is null or replaces_id <> id),
  check (document_number is null or not public.looks_like_ssn(document_number)),
  check (not public.looks_like_ssn(name)),
  check (issuer is null or not public.looks_like_ssn(issuer))
);
alter table public.employee_documents alter column owner_id set default auth.uid();
create index if not exists employee_documents_owner on public.employee_documents (owner_id, created_at desc);
create index if not exists employee_documents_open on public.employee_documents (status, created_at) where status = 'Submitted';
create index if not exists employee_documents_expiry on public.employee_documents (expires_on) where expires_on is not null;

-- Reads the earlier document without row-level security, so the insert
-- policy does not query employee_documents and recurse.
create or replace function public.employee_doc_can_replace(p_prev uuid, p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_prev is null or (
    p_owner = (select auth.uid()) and exists (
      select 1 from public.employee_documents d
      where d.id = p_prev and d.owner_id = p_owner
        and d.status in ('Submitted','Accepted','Needs replacement')))
$$;

alter table public.employee_documents enable row level security;
revoke all on public.employee_documents from anon, authenticated;
grant select, insert on public.employee_documents to authenticated;

-- Current staff see and add their own. Former employees still see theirs.
-- Identification is limited to finance and administrators. Certifications
-- and forms are visible to the office, including the job's project managers.
drop policy if exists "read own or office by kind" on public.employee_documents;
create policy "read own or office by kind" on public.employee_documents for select to authenticated using (
  (owner_id = (select auth.uid()) and (
      ((select public.my_access()) = 'staff' and (select public.is_staff()))
      or (select public.my_access()) = 'former'))
  or (category = 'Identification' and (select public.has_role(array['finance','executive','admin'])))
  or (category in ('Certification','Form') and (select public.is_office()))
);

drop policy if exists "staff submit own" on public.employee_documents;
create policy "staff submit own" on public.employee_documents for insert to authenticated with check (
  owner_id = (select auth.uid())
  and (select public.my_access()) = 'staff'
  and (select public.is_staff())
  and status = 'Submitted'
  and reviewed_by is null
  and reviewed_at is null
  and category in ('Certification','Identification','Form')
  and storage_path = owner_id::text || '/' || id::text || '/' || file_name
  and position('/' in file_name) = 0
  and public.employee_doc_can_replace(replaces_id, owner_id)
);
-- No update or delete policy, and no update or delete grant.
-- Review and withdrawal go through the functions below.

create or replace function public.guard_employee_document() returns trigger
language plpgsql security definer set search_path = public as $$
declare prev public.employee_documents;
begin
  if tg_op = 'DELETE' then
    raise exception 'Documents are kept. Withdraw the submission instead of deleting it';
  end if;
  if tg_op = 'UPDATE' then
    if current_setting('crew.trusted_doc', true) is distinct from 'on' then
      raise exception 'Documents are not edited in place. Upload a replacement.';
    end if;
    if new.owner_id is distinct from old.owner_id
       or new.id is distinct from old.id
       or new.storage_path is distinct from old.storage_path
       or new.file_name is distinct from old.file_name
       or new.category is distinct from old.category
       or new.name is distinct from old.name
       or new.issuer is distinct from old.issuer
       or new.document_number is distinct from old.document_number
       or new.issued_on is distinct from old.issued_on
       or new.expires_on is distinct from old.expires_on
       or new.replaces_id is distinct from old.replaces_id
       or new.created_at is distinct from old.created_at then
      raise exception 'The file itself cannot be changed';
    end if;
    return new;
  end if;

  if (select auth.uid()) is null or new.owner_id is distinct from (select auth.uid()) then
    raise exception 'You can only add your own documents';
  end if;
  if not public.is_staff() or public.my_access() is distinct from 'staff' then
    raise exception 'Only current employees can upload documents';
  end if;
  if new.status is distinct from 'Submitted' or new.reviewed_by is not null or new.reviewed_at is not null then
    raise exception 'A new document starts as submitted';
  end if;
  new.review_note := null;
  new.reminder_stage := 999;
  new.reminded_at := null;
  new.name := btrim(new.name);
  new.issuer := nullif(btrim(new.issuer), '');
  new.document_number := nullif(btrim(new.document_number), '');
  if public.looks_like_ssn(new.name) or public.looks_like_ssn(new.issuer) or public.looks_like_ssn(new.document_number) then
    raise exception 'Do not enter a Social Security number. Upload a photo or PDF of the document.';
  end if;
  new.file_name := public.employee_doc_filename(new.file_name);
  new.storage_path := new.owner_id::text || '/' || new.id::text || '/' || new.file_name;
  if new.replaces_id is not null then
    if new.replaces_id = new.id then raise exception 'A document cannot replace itself'; end if;
    select * into prev from public.employee_documents where id = new.replaces_id;
    if prev.id is null or prev.owner_id is distinct from new.owner_id
       or prev.status not in ('Submitted','Accepted','Needs replacement') then
      raise exception 'You can only replace your own document that is still on file';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists employee_documents_guard on public.employee_documents;
create trigger employee_documents_guard before insert or update or delete on public.employee_documents
  for each row execute function public.guard_employee_document();

create or replace function public.on_employee_document() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.category = 'Identification' then
    perform public.notify_roles(array['admin','executive','finance'], 'compliance',
      'Identification document submitted', 'Review it in Compliance.', '/office/compliance', new.owner_id);
  else
    perform public.notify_roles(array['admin','executive','finance','project_manager'], 'compliance',
      'Document submitted: ' || new.category, new.name, '/office/compliance', new.owner_id);
  end if;
  return null;
end $$;
drop trigger if exists employee_documents_notify on public.employee_documents;
create trigger employee_documents_notify after insert on public.employee_documents
  for each row execute function public.on_employee_document();

create or replace function public.review_employee_document(p_id uuid, p_status text, p_note text default null)
returns public.employee_documents
language plpgsql security definer set search_path = public as $$
declare d public.employee_documents;
begin
  if (select auth.uid()) is null then raise exception 'Not allowed'; end if;
  if p_status not in ('Accepted','Needs replacement','Withdrawn') then
    raise exception 'Choose accepted, needs replacement, or withdrawn';
  end if;
  select * into d from public.employee_documents where id = p_id for update;
  if not found then raise exception 'Document not found'; end if;
  if d.owner_id = (select auth.uid()) then raise exception 'You cannot review your own document'; end if;
  if d.status = 'Withdrawn' then raise exception 'This document was withdrawn'; end if;
  if d.category = 'Identification' then
    if not public.has_role(array['finance','executive','admin']) then raise exception 'Not allowed'; end if;
  elsif not public.is_office() then
    raise exception 'Not allowed';
  end if;
  if p_status = 'Needs replacement' and coalesce(btrim(p_note), '') = '' then
    raise exception 'Say what needs to be replaced';
  end if;
  perform set_config('crew.trusted_doc', 'on', true);
  update public.employee_documents set
    status = p_status,
    review_note = nullif(btrim(p_note), ''),
    reviewed_by = (select auth.uid()),
    reviewed_at = now()
  where id = p_id returning * into d;
  if p_status = 'Accepted' and d.replaces_id is not null then
    update public.employee_documents set
      status = 'Withdrawn',
      review_note = 'Replaced',
      reviewed_by = (select auth.uid()),
      reviewed_at = now()
    where id = d.replaces_id and owner_id = d.owner_id and status <> 'Withdrawn';
  end if;
  perform set_config('crew.trusted_doc', 'off', true);
  perform public.notify_user(d.owner_id, 'compliance',
    case p_status
      when 'Accepted' then 'Document accepted'
      when 'Needs replacement' then 'Document needs a new copy'
      else 'Document withdrawn' end,
    coalesce(nullif(btrim(p_note), ''), d.name), '/documents');
  return d;
end $$;

create or replace function public.withdraw_own_employee_document(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d public.employee_documents;
begin
  if (select auth.uid()) is null then raise exception 'Not allowed'; end if;
  if public.my_access() not in ('staff','former') then raise exception 'Not allowed'; end if;
  select * into d from public.employee_documents where id = p_id and owner_id = (select auth.uid()) for update;
  if not found then raise exception 'Document not found'; end if;
  if d.status <> 'Submitted' then raise exception 'Only a document still waiting for review can be withdrawn'; end if;
  perform set_config('crew.trusted_doc', 'on', true);
  update public.employee_documents set
    status = 'Withdrawn', review_note = 'Withdrawn by the employee',
    reviewed_by = (select auth.uid()), reviewed_at = now()
  where id = p_id;
  perform set_config('crew.trusted_doc', 'off', true);
end $$;

revoke all on function public.employee_doc_filename(text) from public;
revoke all on function public.looks_like_ssn(text) from public;
revoke all on function public.employee_doc_can_replace(uuid, uuid) from public;
revoke all on function public.guard_employee_document() from public;
revoke all on function public.on_employee_document() from public;
revoke all on function public.review_employee_document(uuid, text, text) from public;
revoke all on function public.withdraw_own_employee_document(uuid) from public;
grant execute on function public.employee_doc_filename(text), public.looks_like_ssn(text), public.employee_doc_can_replace(uuid, uuid) to authenticated;
grant execute on function public.guard_employee_document(), public.on_employee_document() to authenticated;
grant execute on function public.review_employee_document(uuid, text, text) to authenticated;
grant execute on function public.withdraw_own_employee_document(uuid) to authenticated;

-- Private bucket. Path is <owner id>/<document id>/<file name>.
insert into storage.buckets (id, name, public) values ('employee-docs', 'employee-docs', false) on conflict do nothing;
drop policy if exists "employee docs read" on storage.objects;
create policy "employee docs read" on storage.objects for select to authenticated using (
  bucket_id = 'employee-docs' and exists (
    select 1 from public.employee_documents d
    where d.storage_path = storage.objects.name
      and (
        (d.owner_id = (select auth.uid()) and (
            ((select public.my_access()) = 'staff' and (select public.is_staff()))
            or (select public.my_access()) = 'former'))
        or (d.category = 'Identification' and (select public.has_role(array['finance','executive','admin'])))
        or (d.category in ('Certification','Form') and (select public.is_office()))
      )));
drop policy if exists "employee docs upload" on storage.objects;
create policy "employee docs upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'employee-docs' and exists (
    select 1 from public.employee_documents d
    where d.storage_path = storage.objects.name
      and d.owner_id = (select auth.uid())
      and d.status = 'Submitted'
      and (select public.my_access()) = 'staff'
      and (select public.is_staff())));
-- No update or delete policy: the file stays. A new copy is a new object.

-- Expiry reminders now cover employee uploads as well as company documents.
create or replace function public.send_expiry_reminders() returns integer
language plpgsql security definer set search_path = public as $$
declare d record; stage int; sent int := 0; days int; who text; access text;
begin
  for d in select * from public.company_documents where expires_on is not null and expires_on <= current_date + 60 loop
    days := d.expires_on - (now() at time zone 'America/Los_Angeles')::date;
    stage := case when days <= 0 then 0 when days <= 7 then 7 when days <= 30 then 30 else 60 end;
    if stage < d.reminder_stage then
      select coalesce(full_name, email) into who from public.profiles where id = d.holder_id;
      perform public.notify_roles(array['admin','executive','finance'], 'compliance',
        case when days <= 0 then 'Expired: ' else 'Expires in ' || days || ' days: ' end || d.name,
        concat_ws(' · ', d.category, who, 'expiry ' || to_char(d.expires_on, 'Mon DD, YYYY')), '/office/compliance');
      if d.holder_id is not null then
        perform public.notify_user(d.holder_id, 'compliance',
          case when days <= 0 then 'Your certification expired: ' else 'Your certification expires in ' || days || ' days: ' end || d.name,
          'Upload a new copy in the app.', '/documents');
      end if;
      update public.company_documents set reminder_stage = stage, reminded_at = now() where id = d.id;
      sent := sent + 1;
    end if;
  end loop;

  for d in select * from public.employee_documents
            where expires_on is not null and expires_on <= current_date + 60 and status in ('Submitted','Accepted','Needs replacement') loop
    days := d.expires_on - (now() at time zone 'America/Los_Angeles')::date;
    stage := case when days <= 0 then 0 when days <= 7 then 7 when days <= 30 then 30 else 60 end;
    if stage < d.reminder_stage then
      select coalesce(access_state, 'staff') into access from public.profiles where id = d.owner_id;
      if access in ('staff','former') then
        perform public.notify_user(d.owner_id, 'compliance',
          case when days <= 0 then 'Your document expired: ' else 'Your document expires in ' || days || ' days: ' end || d.name,
          'Upload a new copy in the app.', '/documents');
      end if;
      if d.category = 'Identification' then
        perform public.notify_roles(array['admin','executive','finance'], 'compliance',
          case when days <= 0 then 'Expired identification' else 'Identification expires in ' || days || ' days' end,
          d.category, '/office/compliance');
      else
        perform public.notify_roles(array['admin','executive','finance','project_manager'], 'compliance',
          case when days <= 0 then 'Expired: ' else 'Expires in ' || days || ' days: ' end || d.name,
          d.category, '/office/compliance');
      end if;
      perform set_config('crew.trusted_doc', 'on', true);
      update public.employee_documents set reminder_stage = stage, reminded_at = now() where id = d.id;
      perform set_config('crew.trusted_doc', 'off', true);
      sent := sent + 1;
    end if;
  end loop;
  return sent;
end $$;

drop trigger if exists audit_employee_documents on public.employee_documents;
create trigger audit_employee_documents after insert or update or delete on public.employee_documents
  for each row execute function public.audit_row();
