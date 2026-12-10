-- Rosenex app schema. Run once in Supabase: SQL Editor > New query > paste > Run.

-- ============ Profiles & roles ============
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'customer' check (role in ('customer','employee','admin')),
  full_name text,
  company text,
  phone text,
  email text,
  created_at timestamptz not null default now()
);

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('employee','admin') from public.profiles where id = auth.uid()), false)
$$;

-- New sign-ups get a customer profile. The very first account becomes admin.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, company, phone, role)
  values (
    new.id, new.email,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'company',
    new.raw_user_meta_data->>'phone',
    case when exists (select 1 from public.profiles) then 'customer' else 'admin' end
  );
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Only admins can change roles.
create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Only an admin can change roles';
  end if;
  if new.id = auth.uid() and old.role = 'admin' and new.role <> 'admin' then
    raise exception 'You cannot remove your own admin role';
  end if;
  return new;
end $$;
create trigger profiles_role_guard before update on public.profiles
  for each row execute function public.guard_profile_role();

alter table public.profiles enable row level security;
create policy "read own or admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "update own or admin" on public.profiles for update using (id = auth.uid() or public.is_admin());

-- ============ Bid Desk (admin only) ============
create table public.bids (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'New bid',
  agency text, bid_no text, location text,
  due_date date, due_time text default '2:00 PM',
  status text not null default 'Pursuing'
    check (status in ('Pursuing','Submitted','Awarded','In progress','Complete','Lost','No-bid')),
  estimator text, eng_estimate numeric, notes text,
  markups jsonb not null default '{"cont":5,"oh":10,"profit":8,"bond":1.5}',
  items jsonb not null default '[]',
  addenda jsonb not null default '[]',
  checklist jsonb not null default '{}',
  request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.bids enable row level security;
create policy "admin all" on public.bids for all using (public.is_admin()) with check (public.is_admin());

-- ============ Customer bid / quote requests ============
create table public.bid_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null default auth.uid() references public.profiles on delete cascade,
  project_name text not null,
  agency text, location text, project_type text,
  bid_due date, description text, plans_url text,
  bond_required boolean not null default false,
  prevailing_wage boolean not null default false,
  status text not null default 'Received'
    check (status in ('Received','Reviewing','Quote sent','Bid submitted','Accepted','Awarded','Not selected','Declined','Withdrawn')),
  quote_amount numeric, response text,
  bid_id uuid references public.bids on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.bids add constraint bids_request_fk foreign key (request_id) references public.bid_requests on delete set null;

-- Customers may only accept a quote or withdraw; everything else is admin.
create or replace function public.guard_request_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if public.is_admin() then return new; end if;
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
create trigger bid_requests_guard before update on public.bid_requests
  for each row execute function public.guard_request_update();

alter table public.bid_requests enable row level security;
create policy "read own or admin" on public.bid_requests for select using (customer_id = auth.uid() or public.is_admin());
create policy "customer creates own" on public.bid_requests for insert
  with check (customer_id = auth.uid() and status = 'Received' and quote_amount is null and response is null);
create policy "update own or admin" on public.bid_requests for update using (customer_id = auth.uid() or public.is_admin());
create policy "admin delete" on public.bid_requests for delete using (public.is_admin());

-- ============ Website leads (contact form, no account needed) ============
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  first_name text not null, last_name text not null, email text not null,
  phone text, organization text, project_type text, description text not null,
  status text not null default 'New' check (status in ('New','Contacted','Converted','Closed')),
  created_at timestamptz not null default now()
);
alter table public.leads enable row level security;
create policy "anyone can submit" on public.leads for insert to anon, authenticated
  with check (status = 'New' and length(description) between 1 and 5000);
create policy "admin reads" on public.leads for select using (public.is_admin());
create policy "admin updates" on public.leads for update using (public.is_admin());
create policy "admin deletes" on public.leads for delete using (public.is_admin());

-- ============ Jobs, time clock, announcements ============
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  name text not null, location text,
  active boolean not null default true,
  bid_id uuid references public.bids on delete set null,
  created_at timestamptz not null default now()
);
alter table public.jobs enable row level security;
create policy "staff read" on public.jobs for select using (public.is_staff());
create policy "admin write" on public.jobs for all using (public.is_admin()) with check (public.is_admin());
insert into public.jobs (name, location) values ('Shop / yard', 'San Diego');

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  job_id uuid references public.jobs on delete set null,
  job_name text,
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  break_minutes integer not null default 0,
  break_started timestamptz,
  note text,
  in_lat double precision, in_lng double precision,
  out_lat double precision, out_lng double precision,
  created_at timestamptz not null default now()
);
-- Employees can't backdate punches: server time is used unless an admin edits.
create or replace function public.guard_time_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.clock_in := now(); new.clock_out := null; new.break_minutes := 0; new.break_started := null;
  else
    new.clock_in := old.clock_in;
    if new.clock_out is not null and old.clock_out is null then new.clock_out := now(); end if;
    if new.break_started is not null and old.break_started is null then new.break_started := now(); end if;
  end if;
  return new;
end $$;
create trigger time_entries_guard before insert or update on public.time_entries
  for each row execute function public.guard_time_entry();
create unique index one_open_shift on public.time_entries (user_id) where clock_out is null;
alter table public.time_entries enable row level security;
create policy "read own or admin" on public.time_entries for select using (user_id = auth.uid() or public.is_admin());
create policy "staff clock in" on public.time_entries for insert with check (user_id = auth.uid() and public.is_staff());
create policy "edit own open shift or admin" on public.time_entries for update
  using ((user_id = auth.uid() and clock_out is null) or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
create policy "admin delete" on public.time_entries for delete using (public.is_admin());

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null, body text,
  pinned boolean not null default false,
  author_id uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
create policy "staff read" on public.announcements for select using (public.is_staff());
create policy "admin write" on public.announcements for all using (public.is_admin()) with check (public.is_admin());

-- ============ Storage: plans & bid documents ============
insert into storage.buckets (id, name, public) values ('plans', 'plans', false) on conflict do nothing;
-- Files live at <customer_id>/<request_id>/<filename>
create policy "upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'plans' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "read own folder or admin" on storage.objects for select to authenticated
  using (bucket_id = 'plans' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "admin delete files" on storage.objects for delete to authenticated
  using (bucket_id = 'plans' and public.is_admin());

-- ============ API access (explicit, in case "auto-grant new tables" is off) ============
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant insert on public.leads to anon;
grant execute on function public.my_role(), public.is_admin(), public.is_staff() to anon, authenticated;
