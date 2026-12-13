-- Rosenex Phase 5: company compliance documents with expiry reminders, and customer messaging on portal requests.
-- Run once in Supabase after 0005.
begin;

-- ============ Compliance documents (licenses, insurance, bonds, certifications) ============
create table if not exists public.company_documents (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  category text not null check (category in ('License','Insurance','Bond','DIR / prevailing wage','Certification','Safety','Tax / W-9','Other')),
  holder_id uuid references public.profiles on delete cascade,   -- null = company document; else a person's certification
  issuer text, number text,
  issued_on date, expires_on date,
  path text, file_name text,
  notes text,
  reminder_stage integer not null default 999,                   -- last reminder sent: 60, 30, 7, 0 (expired); 999 = none yet
  reminded_at timestamptz,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists company_documents_expiry on public.company_documents (expires_on);
alter table public.company_documents enable row level security;
drop policy if exists "office or holder read" on public.company_documents;
drop policy if exists "office write" on public.company_documents;
create policy "office or holder read" on public.company_documents for select using (public.is_office() or (holder_id = auth.uid() and public.is_staff()));
create policy "office write" on public.company_documents for all using (public.is_office()) with check (public.is_office());
grant select, insert, update, delete on public.company_documents to authenticated;
revoke all on public.company_documents from anon;

-- A new expiry date restarts the reminders.
create or replace function public.company_documents_before_write() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.expires_on is distinct from old.expires_on then new.reminder_stage := 999; new.reminded_at := null; end if;
  return new;
end $$;
drop trigger if exists company_documents_before_write on public.company_documents;
create trigger company_documents_before_write before insert or update on public.company_documents
  for each row execute function public.company_documents_before_write();

insert into storage.buckets (id, name, public) values ('company-docs', 'company-docs', false) on conflict do nothing;
-- Storage paths: <document_id>/<file>
drop policy if exists "company docs read" on storage.objects;
drop policy if exists "company docs upload" on storage.objects;
drop policy if exists "company docs delete" on storage.objects;
create policy "company docs read" on storage.objects for select to authenticated using (
  bucket_id = 'company-docs' and exists (select 1 from public.company_documents d where d.id = public.path_project(name)
    and (public.is_office() or (d.holder_id = auth.uid() and public.is_staff()))));
create policy "company docs upload" on storage.objects for insert to authenticated with check (bucket_id = 'company-docs' and public.is_office());
create policy "company docs delete" on storage.objects for delete to authenticated using (bucket_id = 'company-docs' and public.is_office());

-- Sends each reminder once: 60, 30 and 7 days before expiry, and on expiry. Safe to call any number of times
-- (the daily scheduler calls it); it never returns document details.
create or replace function public.send_expiry_reminders() returns integer
language plpgsql security definer set search_path = public as $$
declare d record; stage int; sent int := 0; days int; who text;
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
          'Renew it and send the new card to the office.', '/account');
      end if;
      update public.company_documents set reminder_stage = stage, reminded_at = now() where id = d.id;
      sent := sent + 1;
    end if;
  end loop;
  return sent;
end $$;
revoke execute on function public.send_expiry_reminders() from public;
grant execute on function public.send_expiry_reminders() to anon, authenticated;

-- ============ Customer messaging on portal requests ============
create table if not exists public.request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.bid_requests on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists request_messages_request on public.request_messages (request_id, created_at);
alter table public.request_messages enable row level security;
drop policy if exists "party read" on public.request_messages;
drop policy if exists "party write" on public.request_messages;
create policy "party read" on public.request_messages for select using (
  public.is_office() or exists (select 1 from public.bid_requests r where r.id = request_id and r.customer_id = auth.uid()));
create policy "party write" on public.request_messages for insert with check (
  author_id = auth.uid() and (public.is_office() or exists (select 1 from public.bid_requests r where r.id = request_id and r.customer_id = auth.uid())));
grant select, insert on public.request_messages to authenticated;
revoke all on public.request_messages from anon;

create or replace function public.on_request_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.bid_requests; who text;
begin
  select * into r from public.bid_requests where id = new.request_id;
  select coalesce(full_name, email) into who from public.profiles where id = new.author_id;
  if new.author_id = r.customer_id then
    perform public.notify_roles(array['admin','executive','project_manager'], 'request', 'Message from ' || who || ': ' || r.project_name,
      new.body, '/office/requests/' || r.id, new.author_id);
  else
    perform public.notify_user(r.customer_id, 'request', 'Rosenex replied: ' || r.project_name, new.body, '/portal/requests/' || r.id);
  end if;
  return null;
end $$;
drop trigger if exists request_messages_notify on public.request_messages;
create trigger request_messages_notify after insert on public.request_messages for each row execute function public.on_request_message();

drop trigger if exists audit_company_documents on public.company_documents;
create trigger audit_company_documents after insert or update or delete on public.company_documents for each row execute function public.audit_row();

commit;
