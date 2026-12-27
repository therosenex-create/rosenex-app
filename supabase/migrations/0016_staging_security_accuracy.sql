-- =====================================================================
-- 0016: Staging security, confidentiality, hours exclusions, and modules.
-- =====================================================================
-- Additive and re-runnable on top of 0001-0015.
-- Do not apply this to production from the app repo. Rosenex reviews it
-- and runs it on staging first.
--
-- This file does not:
--   * change QuickBooks, payroll dollars, or invitations
--   * enroll or alter MFA factors
--   * delete or rewrite punches in place
--   * invent DIR renewal dates (display status is derived from expiry)
--   * assign project managers or crews
--
-- Hours only. No wages, rates, taxes, or pay.
-- =====================================================================

-- ---------- Helpers ----------
-- Full books are the administrator/CEO with two-factor. Finance and executive
-- keep non-financial office work. A later decision can widen this.
create or replace function public.is_confidential_officer() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(array['admin']) and public.is_aal2()
$$;

-- Executives have no safety-record access. An administrator needs two-factor.
create or replace function public.safety_record_blocked() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(array['executive'])
      or (public.has_role(array['admin']) and not public.is_aal2())
$$;

create or replace function public.can_see_all_projects() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.has_role(array['finance'])
$$;

create or replace function public.is_confidential_doc_category(cat text) returns boolean
language sql immutable set search_path = public as $$
  select cat in ('Insurance', 'Bond', 'DIR / prevailing wage', 'Tax / W-9', 'Policy', 'Other')
$$;

-- Supervisors see assigned projects only. Finance and administrators see all.
create or replace function public.can_see_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_see_all_projects() or public.is_project_member(pid)
$$;

-- A project manager manages only jobs where they are PM or superintendent.
create or replace function public.can_manage_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (public.is_staff() and exists (
    select 1 from public.jobs where id = pid and auth.uid() in (pm_id, super_id)))
$$;

-- Scheduled crew can read a job card without contract or budget.
create or replace function public.crew_job_card(pid uuid)
returns table (id uuid, name text, job_no text, location text, status text)
language sql stable security definer set search_path = public as $$
  select j.id, j.name, j.job_no, j.location, j.status
  from public.jobs j
  where j.id = pid
    and (
      public.can_see_project(j.id)
      or public.on_scheduled_job(j.id)
      or public.crew_on_job(j.id)
    )
$$;

create or replace function public.staff_directory()
returns table (
  id uuid, full_name text, email text, phone text, role text, title text, trade text,
  active boolean, access_state text, employment_status text, company text
)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.email, p.phone, p.role, p.title, p.trade,
         p.active, p.access_state, p.employment_status, p.company
  from public.profiles p
  where public.is_staff()
    and p.role <> 'customer'
$$;

-- Company-wide punch review is the CEO/admin with two-factor.
-- Supervisors still review punches for employees on jobs they manage.
create or replace function public.can_review_user(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (public.has_role(array['admin']) and public.is_aal2())
      or (public.has_role(array['project_manager']) and exists (
            select 1 from public.project_members m
            join public.jobs j on j.id = m.project_id
            where m.user_id = uid and auth.uid() in (j.pm_id, j.super_id)))
$$;

drop policy if exists "admin reads" on public.audit_log;
drop policy if exists "ceo reads audit log" on public.audit_log;
create policy "ceo reads audit log" on public.audit_log for select
  using (public.is_confidential_officer());

-- ---------- Profiles: coworkers cannot read employment or payroll fields ----------
drop policy if exists "read own or admin" on public.profiles;
drop policy if exists "read own, staff directory, office reads all" on public.profiles;
drop policy if exists "read own or confidential officer" on public.profiles;
create policy "read own or confidential officer" on public.profiles for select
  using (
    id = auth.uid()
    or public.is_confidential_officer()
    or (public.is_office() and role = 'customer')
  );

-- ---------- Jobs and project finance ----------
drop policy if exists "office or team read" on public.jobs;
create policy "office or team read" on public.jobs for select
  using (public.can_see_project(id));

drop policy if exists "office write" on public.jobs;
drop policy if exists "books or assigned manager write" on public.jobs;
create policy "books or assigned manager write" on public.jobs for all
  using (public.can_see_all_projects() or public.can_manage_project(id))
  with check (public.can_see_all_projects() or public.can_manage_project(id) or public.is_admin());

drop policy if exists "office all" on public.sov_items;
drop policy if exists "finance sov" on public.sov_items;
create policy "finance sov" on public.sov_items for all
  using (public.is_confidential_officer())
  with check (public.is_confidential_officer());

drop policy if exists "office read" on public.change_orders;
drop policy if exists "office draft write" on public.change_orders;
drop policy if exists "office draft update" on public.change_orders;
drop policy if exists "office draft delete" on public.change_orders;
drop policy if exists "finance change orders read" on public.change_orders;
drop policy if exists "finance change orders write" on public.change_orders;
drop policy if exists "finance change orders update" on public.change_orders;
drop policy if exists "finance change orders delete" on public.change_orders;
create policy "finance change orders read" on public.change_orders for select
  using (public.is_confidential_officer());
create policy "finance change orders write" on public.change_orders for insert
  with check (public.is_confidential_officer() and status = 'Draft' and approval_id is null);
create policy "finance change orders update" on public.change_orders for update
  using (public.is_confidential_officer() and status in ('Draft', 'Rejected'))
  with check (public.is_confidential_officer());
create policy "finance change orders delete" on public.change_orders for delete
  using (public.is_confidential_officer() and status in ('Draft', 'Rejected'));

drop policy if exists "office read" on public.pay_apps;
drop policy if exists "office create" on public.pay_apps;
drop policy if exists "office draft edit" on public.pay_apps;
drop policy if exists "office draft delete" on public.pay_apps;
drop policy if exists "finance pay apps read" on public.pay_apps;
drop policy if exists "finance pay apps create" on public.pay_apps;
drop policy if exists "finance pay apps edit" on public.pay_apps;
drop policy if exists "finance pay apps delete" on public.pay_apps;
create policy "finance pay apps read" on public.pay_apps for select
  using (public.is_confidential_officer());
create policy "finance pay apps create" on public.pay_apps for insert
  with check (public.is_confidential_officer() and status = 'Draft');
create policy "finance pay apps edit" on public.pay_apps for update
  using (public.is_confidential_officer() and status = 'Draft')
  with check (public.is_confidential_officer() and status = 'Draft');
create policy "finance pay apps delete" on public.pay_apps for delete
  using (public.is_confidential_officer() and status = 'Draft');

drop policy if exists "office read" on public.pay_app_lines;
drop policy if exists "office draft write" on public.pay_app_lines;
drop policy if exists "finance pay app lines read" on public.pay_app_lines;
drop policy if exists "finance pay app lines write" on public.pay_app_lines;
create policy "finance pay app lines read" on public.pay_app_lines for select
  using (public.is_confidential_officer());
create policy "finance pay app lines write" on public.pay_app_lines for all
  using (public.is_confidential_officer() and exists (
    select 1 from public.pay_apps a where a.id = pay_app_id and a.status = 'Draft'))
  with check (public.is_confidential_officer() and exists (
    select 1 from public.pay_apps a where a.id = pay_app_id and a.status = 'Draft'));

-- ---------- Company documents and storage ----------
alter table public.company_documents add column if not exists project_id uuid references public.jobs on delete set null;

drop policy if exists "office, holder, or published crew docs" on public.company_documents;
drop policy if exists "scoped company documents" on public.company_documents;
create policy "scoped company documents" on public.company_documents for select using (
  public.is_confidential_officer()
  or (holder_id = auth.uid() and public.my_access() in ('staff', 'former'))
  or (crew_visible and holder_id is null and public.is_staff()
      and not public.is_confidential_doc_category(category))
  or (public.has_role(array['project_manager']) and project_id is not null
      and public.can_see_project(project_id)
      and not public.is_confidential_doc_category(category))
);

drop policy if exists "office write" on public.company_documents;
drop policy if exists "confidential officers write company documents" on public.company_documents;
drop policy if exists "ceo writes company documents" on public.company_documents;
drop policy if exists "ceo updates company documents" on public.company_documents;
drop policy if exists "ceo deletes company documents" on public.company_documents;
create policy "ceo writes company documents" on public.company_documents for insert
  with check (public.is_confidential_officer());
create policy "ceo updates company documents" on public.company_documents for update
  using (public.is_confidential_officer()) with check (public.is_confidential_officer());
create policy "ceo deletes company documents" on public.company_documents for delete
  using (public.is_confidential_officer());

drop policy if exists "company docs upload" on storage.objects;
drop policy if exists "company docs delete" on storage.objects;
create policy "company docs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'company-docs' and public.is_confidential_officer());
create policy "company docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'company-docs' and public.is_confidential_officer());

drop policy if exists "company docs read" on storage.objects;
create policy "company docs read" on storage.objects for select to authenticated using (
  bucket_id = 'company-docs' and exists (
    select 1 from public.company_documents d
    where d.id = public.path_project(storage.objects.name)
      and (
        public.is_confidential_officer()
        or (d.holder_id = auth.uid() and public.my_access() in ('staff', 'former'))
        or (d.crew_visible and d.holder_id is null and public.is_staff()
            and not public.is_confidential_doc_category(d.category))
        or (public.has_role(array['project_manager']) and d.project_id is not null
            and public.can_see_project(d.project_id)
            and not public.is_confidential_doc_category(d.category))
      )
  )
);

-- ---------- Financial tables require two-factor ----------
drop policy if exists "books officers" on public.vendors;
create policy "books officers" on public.vendors for all to authenticated
  using ((select public.is_confidential_officer()))
  with check ((select public.is_confidential_officer()));

drop policy if exists "books officers" on public.chart_of_accounts;
create policy "books officers" on public.chart_of_accounts for all to authenticated
  using ((select public.is_confidential_officer()))
  with check ((select public.is_confidential_officer()));

drop policy if exists "books officers" on public.vendor_bills;
create policy "books officers" on public.vendor_bills for all to authenticated
  using ((select public.is_confidential_officer()))
  with check ((select public.is_confidential_officer()));

drop policy if exists "books officers" on public.financial_reports;
create policy "books officers" on public.financial_reports for all to authenticated
  using ((select public.is_confidential_officer()))
  with check ((select public.is_confidential_officer()));

drop policy if exists "books officers read ledger" on public.financial_transactions;
create policy "books officers read ledger" on public.financial_transactions for select to authenticated
  using ((select public.is_confidential_officer()));
drop policy if exists "books officers write ledger" on public.financial_transactions;
create policy "books officers write ledger" on public.financial_transactions for insert to authenticated
  with check ((select public.is_confidential_officer()));
drop policy if exists "books officers update ledger" on public.financial_transactions;
create policy "books officers update ledger" on public.financial_transactions for update to authenticated
  using ((select public.is_confidential_officer()))
  with check ((select public.is_confidential_officer()));
drop policy if exists "books officers delete ledger" on public.financial_transactions;
create policy "books officers delete ledger" on public.financial_transactions for delete to authenticated
  using ((select public.is_confidential_officer()));

drop policy if exists "books officers read payments" on public.payments;
create policy "books officers read payments" on public.payments for select to authenticated
  using ((select public.is_confidential_officer()));
drop policy if exists "books officers write payments" on public.payments;
create policy "books officers write payments" on public.payments for insert to authenticated
  with check ((select public.is_confidential_officer()));
drop policy if exists "books officers update payments" on public.payments;
create policy "books officers update payments" on public.payments for update to authenticated
  using ((select public.is_confidential_officer()))
  with check ((select public.is_confidential_officer()));
drop policy if exists "books officers delete payments" on public.payments;
create policy "books officers delete payments" on public.payments for delete to authenticated
  using ((select public.is_confidential_officer()));

drop policy if exists "books officers" on public.dir_registrations;
create policy "books officers" on public.dir_registrations for all to authenticated
  using ((select public.is_confidential_officer()))
  with check ((select public.is_confidential_officer()));
drop policy if exists "books officers" on public.dir_ecpr_submissions;
create policy "books officers" on public.dir_ecpr_submissions for all to authenticated
  using ((select public.is_confidential_officer()))
  with check ((select public.is_confidential_officer()));
drop policy if exists "books officers" on public.dir_compliance_cases;
create policy "books officers" on public.dir_compliance_cases for all to authenticated
  using ((select public.is_confidential_officer()))
  with check ((select public.is_confidential_officer()));

drop policy if exists "finance docs read" on storage.objects;
create policy "finance docs read" on storage.objects for select to authenticated
  using (bucket_id = 'finance-docs' and (select public.is_confidential_officer()));
drop policy if exists "finance docs upload" on storage.objects;
create policy "finance docs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'finance-docs' and (select public.is_confidential_officer()));
drop policy if exists "finance docs delete" on storage.objects;
create policy "finance docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'finance-docs' and (select public.is_confidential_officer()));

drop policy if exists "dir docs read" on storage.objects;
create policy "dir docs read" on storage.objects for select to authenticated
  using (bucket_id = 'dir-docs' and (select public.is_confidential_officer()));
drop policy if exists "dir docs upload" on storage.objects;
create policy "dir docs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'dir-docs' and (select public.is_confidential_officer()));
drop policy if exists "dir docs delete" on storage.objects;
create policy "dir docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'dir-docs' and (select public.is_confidential_officer()));

-- ---------- Punch exclusions: original row stays; hours skip the punch ----------
create table if not exists public.time_entry_exclusions (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.time_entries on delete restrict,
  excluded_by uuid not null references public.profiles on delete restrict,
  excluded_at timestamptz not null default now(),
  reason text not null check (length(btrim(reason)) between 3 and 500),
  restored_at timestamptz,
  restored_by uuid references public.profiles on delete set null,
  restore_reason text,
  unique (entry_id)
);
alter table public.time_entry_exclusions enable row level security;
drop policy if exists "reviewer reads exclusions" on public.time_entry_exclusions;
create policy "reviewer reads exclusions" on public.time_entry_exclusions for select
  using (
    exists (
      select 1 from public.time_entries t
      where t.id = entry_id
        and ((t.user_id = auth.uid() and public.my_access() = 'staff') or public.can_review_user(t.user_id) or public.is_admin())
    )
  );
revoke insert, update, delete on public.time_entry_exclusions from authenticated, anon;
grant select on public.time_entry_exclusions to authenticated;

create or replace function public.punch_excluded(p_entry uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.time_entry_exclusions x
    where x.entry_id = p_entry and x.restored_at is null
  )
$$;

create or replace function public.exclude_time_entry(p_entry uuid, p_reason text)
returns public.time_entry_exclusions
language plpgsql security definer set search_path = public as $$
declare
  e public.time_entries;
  row public.time_entry_exclusions;
begin
  if not (public.has_role(array['admin']) and public.is_aal2()) then
    raise exception 'Only an administrator with two-factor can exclude a punch from hours';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'Enter why this punch is excluded';
  end if;
  select * into e from public.time_entries where id = p_entry;
  if e.id is null then raise exception 'Punch not found'; end if;
  insert into public.time_entry_exclusions (entry_id, excluded_by, reason)
  values (p_entry, auth.uid(), btrim(p_reason))
  on conflict (entry_id) do update
    set restored_at = null, restored_by = null, restore_reason = null,
        excluded_by = auth.uid(), excluded_at = now(), reason = btrim(p_reason)
  returning * into row;
  insert into public.audit_log (actor_id, action, table_name, row_id, changes)
  values (auth.uid(), 'exclude_from_hours', 'time_entries', p_entry::text, jsonb_build_object('reason', btrim(p_reason)));
  return row;
end $$;

create or replace function public.restore_time_entry_hours(p_entry uuid, p_reason text)
returns public.time_entry_exclusions
language plpgsql security definer set search_path = public as $$
declare row public.time_entry_exclusions;
begin
  if not (public.has_role(array['admin']) and public.is_aal2()) then
    raise exception 'Only an administrator with two-factor can restore a punch to hours';
  end if;
  update public.time_entry_exclusions
     set restored_at = now(), restored_by = auth.uid(), restore_reason = nullif(btrim(p_reason), '')
   where entry_id = p_entry and restored_at is null
   returning * into row;
  if row.id is null then raise exception 'No active exclusion for this punch'; end if;
  insert into public.audit_log (actor_id, action, table_name, row_id, changes)
  values (auth.uid(), 'restore_hours', 'time_entries', p_entry::text, jsonb_build_object('reason', coalesce(nullif(btrim(p_reason), ''), 'Restored to hours')));
  return row;
end $$;

create or replace view public.time_entries_effective with (security_invoker = true) as
  select t.* from public.time_entries t
  where t.voided_at is null
    and not exists (
      select 1 from public.time_entry_exclusions x
      where x.entry_id = t.id and x.restored_at is null
    );

create or replace function public.week_hours(uid uuid, ws date)
returns table (regular_hours numeric, overtime_hours numeric, double_hours numeric, open_shifts int)
language sql stable security definer set search_path = public as $$
  with e as (
    select t.*, coalesce((select sum(extract(epoch from (coalesce(b.ended_at, now()) - b.started_at)) / 60)
                          from public.break_entries b where b.time_entry_id = t.id and b.kind = 'Meal'), 0) as meal_min
    from public.time_entries t
    where t.user_id = uid and public.pacific_week(t.clock_in) = ws and t.voided_at is null
      and not public.punch_excluded(t.id)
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

-- Recreate attendance readers so excluded punches stay visible in the punch
-- list but do not count as worked hours. Original 0013 bodies are preserved
-- except for the exclusion predicate.
create or replace function public.attendance_daily(p_from date, p_to date)
returns table (
  entry_id uuid, user_id uuid, work_date date, clock_in timestamptz, clock_out timestamptz,
  break_minutes integer, meal_minutes integer, unpaid_minutes integer, paid_hours numeric,
  meal_status text, meal_premium boolean, meal_premium_reason text, job_id uuid, job_name text,
  job_no text, job_location text, source text, note text, open_shift boolean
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
    t.id, t.user_id, (t.clock_in at time zone 'America/Los_Angeles')::date,
    t.clock_in, t.clock_out, t.break_minutes, t.meal_minutes,
    public.punch_unpaid_minutes(t),
    case when public.punch_excluded(t.id) then 0 else public.punch_paid_hours(t) end,
    t.meal_status, t.meal_premium, t.meal_premium_reason, t.job_id, t.job_name,
    j.job_no, j.location, t.source, t.note, t.clock_out is null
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

create or replace function public.period_hours(uid uuid, p_from date, p_to date)
returns table (
  paid_hours numeric, regular_hours numeric, overtime_hours numeric, double_hours numeric,
  open_shifts integer, meal_premiums integer
)
language plpgsql stable security definer set search_path = public as $$
declare
  d date; ws date; per_day numeric[]; h numeric; i int; worked int; seventh boolean;
  reg numeric := 0; ot numeric := 0; dt numeric := 0;
  week_reg numeric; week_ot numeric; week_dt numeric;
  total numeric := 0; open_n int := 0; prem int := 0;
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
  where t.user_id = uid and t.voided_at is null and not public.punch_excluded(t.id)
    and (t.clock_in at time zone 'America/Los_Angeles')::date between p_from and p_to;

  ws := public.pacific_week((p_from::timestamp at time zone 'America/Los_Angeles'));
  while ws <= p_to loop
    per_day := array[0,0,0,0,0,0,0]::numeric[];
    for i in 0..6 loop
      d := ws + i;
      if d between p_from and p_to then
        select coalesce(sum(public.punch_paid_hours(t)), 0) into h
        from public.time_entries t
        where t.user_id = uid and t.voided_at is null and not public.punch_excluded(t.id)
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

-- ---------- DIR display support and reminders ----------
alter table public.dir_registrations
  add column if not exists reminder_stage integer not null default 999,
  add column if not exists reminded_at timestamptz,
  add column if not exists confirmed_renewal_on date,
  add column if not exists confirmation_source text;

create or replace function public.dir_registration_display_status(p_expires date, p_confirmed date default null)
returns text
language sql stable set search_path = public as $$
  select case
    when coalesce(p_confirmed, p_expires) is null then 'Expiry not entered'
    when coalesce(p_confirmed, p_expires) < (now() at time zone 'America/Los_Angeles')::date then 'Expired'
    when coalesce(p_confirmed, p_expires) = (now() at time zone 'America/Los_Angeles')::date then 'Expires today'
    else 'Current'
  end
$$;

-- ---------- Awarded bid uniqueness ----------
create unique index if not exists jobs_one_per_bid on public.jobs (bid_id) where bid_id is not null;

-- ---------- Estimating extras on the existing bid desk ----------
alter table public.bids
  add column if not exists takeoff_notes text,
  add column if not exists quote_log jsonb not null default '[]'::jsonb;

-- ---------- Document versions and signature tracking ----------
alter table public.company_documents
  add column if not exists version_no integer not null default 1,
  add column if not exists replaces_id uuid references public.company_documents on delete set null,
  add column if not exists signature_status text not null default 'Not required'
    check (signature_status in ('Not required', 'Awaiting signature', 'Signed', 'Declined')),
  add column if not exists signed_on date,
  add column if not exists signed_by text;

create table if not exists public.company_document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.company_documents on delete cascade,
  version_no integer not null,
  path text,
  file_name text,
  notes text,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (document_id, version_no)
);
alter table public.company_document_versions enable row level security;
drop policy if exists "same as parent document" on public.company_document_versions;
create policy "same as parent document" on public.company_document_versions for select using (
  exists (select 1 from public.company_documents d where d.id = document_id)
);
drop policy if exists "office writes versions" on public.company_document_versions;
create policy "office writes versions" on public.company_document_versions for insert
  with check (public.is_confidential_officer());
grant select, insert on public.company_document_versions to authenticated;

-- ---------- Employee safety reads for own training ----------
drop policy if exists "office safety" on public.safety_training_records;
drop policy if exists "office or own training" on public.safety_training_records;
drop policy if exists "office writes training" on public.safety_training_records;
create policy "office or own training" on public.safety_training_records for select
  using (
    public.is_confidential_officer()
    or (employee_id = auth.uid() and not public.safety_record_blocked())
    or (public.has_role(array['project_manager']) and exists (
      select 1 from public.jobs j
      where auth.uid() in (j.pm_id, j.super_id)
        and (j.pm_id = employee_id or j.super_id = employee_id
          or exists (select 1 from public.project_members m where m.project_id = j.id and m.user_id = employee_id))
    ))
  );
create policy "office writes training" on public.safety_training_records for insert
  with check (public.is_confidential_officer());
drop policy if exists "office updates training" on public.safety_training_records;
create policy "office updates training" on public.safety_training_records for update
  using (public.is_confidential_officer()) with check (public.is_confidential_officer());

drop policy if exists "office safety" on public.safety_inspections;
drop policy if exists "office or assigned inspection" on public.safety_inspections;
drop policy if exists "office writes inspections" on public.safety_inspections;
create policy "office or assigned inspection" on public.safety_inspections for select
  using (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and (public.can_see_project(project_id) or public.crew_on_job(project_id))
    )
  );
create policy "office writes inspections" on public.safety_inspections for insert
  with check (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_manage_project(project_id)
    )
  );
drop policy if exists "office updates inspections" on public.safety_inspections;
create policy "office updates inspections" on public.safety_inspections for update
  using (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_manage_project(project_id)
    )
  )
  with check (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_manage_project(project_id)
    )
  );

drop policy if exists "office all" on public.job_costs;
drop policy if exists "finance job costs" on public.job_costs;
create policy "finance job costs" on public.job_costs for all
  using (public.is_confidential_officer()) with check (public.is_confidential_officer());

drop policy if exists "office safety" on public.safety_incidents;
drop policy if exists "office or assigned incident" on public.safety_incidents;
create policy "office or assigned incident" on public.safety_incidents for select
  using (
    public.is_confidential_officer()
    or (employee_id = auth.uid() and not public.safety_record_blocked())
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_see_project(project_id)
    )
  );
drop policy if exists "office writes incidents" on public.safety_incidents;
create policy "office writes incidents" on public.safety_incidents for insert
  with check (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_manage_project(project_id)
    )
  );
drop policy if exists "office updates incidents" on public.safety_incidents;
create policy "office updates incidents" on public.safety_incidents for update
  using (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_manage_project(project_id)
    )
  )
  with check (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_manage_project(project_id)
    )
  );

drop policy if exists "office safety" on public.safety_form_archives;
drop policy if exists "office or assigned archive" on public.safety_form_archives;
create policy "office or assigned archive" on public.safety_form_archives for select
  using (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_see_project(project_id)
    )
  );
drop policy if exists "office writes archives" on public.safety_form_archives;
create policy "office writes archives" on public.safety_form_archives for insert
  with check (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_manage_project(project_id)
    )
  );
drop policy if exists "office updates archives" on public.safety_form_archives;
create policy "office updates archives" on public.safety_form_archives for update
  using (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_manage_project(project_id)
    )
  )
  with check (
    public.is_confidential_officer()
    or (
      not public.safety_record_blocked()
      and project_id is not null
      and public.can_manage_project(project_id)
    )
  );

-- Executives cannot read or write the safety archive bucket. Finance keeps
-- the office access it already had. The administrator needs two-factor.
drop policy if exists "safety archive read" on storage.objects;
create policy "safety archive read" on storage.objects for select to authenticated
  using (
    bucket_id = 'safety-archive'
    and not public.has_role(array['executive'])
    and (public.is_confidential_officer() or public.has_role(array['finance','project_manager']))
  );
drop policy if exists "safety archive upload" on storage.objects;
create policy "safety archive upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'safety-archive'
    and not public.has_role(array['executive'])
    and (public.is_confidential_officer() or public.has_role(array['finance','project_manager']))
  );
drop policy if exists "safety archive delete" on storage.objects;
create policy "safety archive delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'safety-archive'
    and not public.has_role(array['executive'])
    and (public.is_confidential_officer() or public.has_role(array['finance','project_manager']))
  );

-- Live safety forms, toolbox talks, and signatures. Employees keep their own
-- tailgate attendance. Executives and an administrator without two-factor do not.
drop policy if exists "crew read talks" on public.toolbox_talks;
create policy "crew read talks" on public.toolbox_talks for select using (
  not public.safety_record_blocked()
  and (public.is_confidential_officer() or conducted_by = auth.uid() or public.crew_on_job(project_id)));
drop policy if exists "crew start talks" on public.toolbox_talks;
create policy "crew start talks" on public.toolbox_talks for insert with check (
  not public.safety_record_blocked()
  and conducted_by = auth.uid()
  and (public.is_confidential_officer() or public.crew_on_job(project_id)));

drop policy if exists "read signatures with the talk" on public.toolbox_signatures;
create policy "read signatures with the talk" on public.toolbox_signatures for select using (
  not public.safety_record_blocked()
  and exists (select 1 from public.toolbox_talks t where t.id = talk_id
    and (public.is_confidential_officer() or t.conducted_by = auth.uid() or public.crew_on_job(t.project_id))));
drop policy if exists "sign the talk" on public.toolbox_signatures;
create policy "sign the talk" on public.toolbox_signatures for insert with check (
  not public.safety_record_blocked()
  and public.signature_ok(signature)
  and exists (select 1 from public.profiles p where p.id = user_id and p.role <> 'customer' and p.active)
  and exists (select 1 from public.toolbox_talks t where t.id = talk_id
    and (public.is_confidential_officer() or public.crew_on_job(t.project_id))
    and (user_id = auth.uid() or t.conducted_by = auth.uid())));

drop policy if exists "author or job lead reads" on public.safety_forms;
create policy "author or job lead reads" on public.safety_forms for select using (
  public.is_confidential_officer()
  or (
    not public.safety_record_blocked()
    and (author_id = auth.uid() or public.manages_this_project(project_id))
  ));
drop policy if exists "staff files own form" on public.safety_forms;
create policy "staff files own form" on public.safety_forms for insert with check (
  not public.safety_record_blocked()
  and author_id = auth.uid() and public.is_staff() and public.signature_ok(signature)
  and (project_id is null or public.crew_on_job(project_id) or public.is_confidential_officer()));

-- Communications history is the CEO/administrator with two-factor.
drop policy if exists "admin read" on public.comms_snapshot;
drop policy if exists "ceo reads comms snapshot" on public.comms_snapshot;
create policy "ceo reads comms snapshot" on public.comms_snapshot for select
  using (public.is_confidential_officer());
drop policy if exists "admin all" on public.comms_writers;
drop policy if exists "ceo manages comms writers" on public.comms_writers;
create policy "ceo manages comms writers" on public.comms_writers for all
  using (public.is_confidential_officer()) with check (public.is_confidential_officer());

create or replace function public.comms_import(p jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare gen timestamptz;
begin
  if auth.uid() is null
     or not (public.is_confidential_officer() or exists (select 1 from public.comms_writers w where w.user_id = auth.uid())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or (p ->> 'schema_version') is distinct from '1'
     or jsonb_typeof(p -> 'communications') is distinct from 'array'
     or jsonb_typeof(p -> 'callbacks') is distinct from 'array'
     or jsonb_typeof(p -> 'caller_history') is distinct from 'array' then
    raise exception 'Not a schema_version 1 dashboard export' using errcode = '22023';
  end if;
  gen := (p ->> 'generated_at')::timestamptz;
  if gen is null then raise exception 'generated_at is required' using errcode = '22023'; end if;
  insert into public.comms_snapshot (id, schema_version, generated_at, payload)
  values (true, 1, gen, p)
  on conflict (id) do update
    set schema_version = 1, generated_at = excluded.generated_at, payload = excluded.payload,
        imported_at = now(), imported_by = auth.uid()
    where public.comms_snapshot.generated_at <= excluded.generated_at;
  return (select generated_at from public.comms_snapshot where id);
end $$;

-- Confidential payroll records stay with the CEO/admin and two-factor.
-- Employees still read their own published pay documents.
create or replace function public.is_payroll_officer() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(array['admin']) and public.is_aal2()
$$;

drop policy if exists "payroll officers" on public.payroll_import_batches;
create policy "payroll officers" on public.payroll_import_batches for select
  using (public.is_payroll_officer());
drop policy if exists "payroll officers create" on public.payroll_import_batches;
create policy "payroll officers create" on public.payroll_import_batches for insert
  with check (public.is_payroll_officer() and status = 'Review');

drop policy if exists "own published or officer" on public.payroll_documents;
create policy "own published or officer" on public.payroll_documents for select using (
  (employee_id = auth.uid() and status = 'Published'
    and public.my_access() in ('staff','former')
    and public.payroll_doc_matches(auth.uid(), doc_type))
  or public.is_payroll_officer());
drop policy if exists "officer add" on public.payroll_documents;
create policy "officer add" on public.payroll_documents for insert
  with check (public.is_payroll_officer() and status = 'Pending');
drop policy if exists "officer match" on public.payroll_documents;
create policy "officer match" on public.payroll_documents for update
  using (public.is_payroll_officer() and status = 'Pending')
  with check (public.is_payroll_officer() and status = 'Pending');

drop policy if exists "payroll docs read" on storage.objects;
create policy "payroll docs read" on storage.objects for select to authenticated using (
  bucket_id = 'payroll-docs' and exists (
    select 1 from public.payroll_documents d where d.storage_path = name
      and ((d.employee_id = auth.uid() and d.status = 'Published'
            and public.my_access() in ('staff','former')
            and public.payroll_doc_matches(auth.uid(), d.doc_type))
        or public.is_payroll_officer())));
drop policy if exists "payroll docs upload" on storage.objects;
create policy "payroll docs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'payroll-docs' and public.is_payroll_officer());

create or replace function public.finance_approve_batch(p_batch uuid) returns public.payroll_import_batches
language plpgsql security definer set search_path = public as $$
declare b public.payroll_import_batches; bad integer;
begin
  if not public.is_payroll_officer() then raise exception 'Two-factor administrator sign-in required'; end if;
  select * into b from public.payroll_import_batches where id = p_batch for update;
  if not found then raise exception 'Batch not found'; end if;
  if b.status <> 'Review' then raise exception 'Batch is not in review'; end if;
  if not exists (select 1 from public.payroll_documents where batch_id = p_batch and status = 'Pending') then
    raise exception 'This batch has no files. Add the QuickBooks PDF first.';
  end if;
  select count(*) into bad from public.payroll_documents where batch_id = p_batch and status = 'Pending' and match_status in ('Unmatched','Duplicate');
  if bad > 0 then raise exception '% document(s) still unmatched or duplicate', bad; end if;
  update public.payroll_import_batches set status = 'Finance approved', finance_reviewed_by = auth.uid(), finance_reviewed_at = now()
   where id = p_batch returning * into b;
  return b;
end $$;

-- An excluded open punch stays on the original row, but it must not block a
-- later real clock-in or count as the current open shift.
-- The lock table is the database guarantee: two simultaneous check-ins cannot
-- both take the same user_id. Excluded punches release the lock without
-- changing the original punch row.
drop index if exists public.one_open_shift;
create table if not exists public.open_shift_locks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  entry_id uuid not null unique references public.time_entries(id) on delete cascade
);
alter table public.open_shift_locks enable row level security;
revoke all on public.open_shift_locks from authenticated, anon;

create or replace function public.punch_counts_as_open(p_entry uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.time_entries t
    where t.id = p_entry
      and t.clock_out is null
      and t.voided_at is null
      and not public.punch_excluded(t.id)
  )
$$;

create or replace function public.sync_open_shift_lock(p_entry uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select user_id into uid from public.time_entries where id = p_entry;
  if uid is null then return; end if;
  delete from public.open_shift_locks where entry_id = p_entry;
  if public.punch_counts_as_open(p_entry) then
    begin
      insert into public.open_shift_locks (user_id, entry_id) values (uid, p_entry);
    exception when unique_violation then
      raise exception 'Already clocked in' using errcode = '23505';
    end;
  end if;
end $$;

create or replace function public.time_entries_sync_open_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.sync_open_shift_lock(new.id);
  return new;
end $$;
drop trigger if exists time_entries_sync_open_lock on public.time_entries;
create trigger time_entries_sync_open_lock
  after insert or update on public.time_entries
  for each row execute function public.time_entries_sync_open_lock();

create or replace function public.exclusions_sync_open_lock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.sync_open_shift_lock(coalesce(new.entry_id, old.entry_id));
  return coalesce(new, old);
end $$;
drop trigger if exists exclusions_sync_open_lock on public.time_entry_exclusions;
create trigger exclusions_sync_open_lock
  after insert or update on public.time_entry_exclusions
  for each row execute function public.exclusions_sync_open_lock();

do $$
begin
  if exists (
    select t.user_id
      from public.time_entries t
     where t.clock_out is null
       and t.voided_at is null
       and not public.punch_excluded(t.id)
     group by t.user_id
    having count(*) > 1
  ) then
    raise exception 'More than one counted open punch exists for the same person';
  end if;
end $$;

delete from public.open_shift_locks l
 where not public.punch_counts_as_open(l.entry_id);

insert into public.open_shift_locks (user_id, entry_id)
select t.user_id, t.id
  from public.time_entries t
 where t.clock_out is null
   and t.voided_at is null
   and not public.punch_excluded(t.id)
on conflict (user_id) do nothing;

-- The unique open_shift_locks row is the concurrency guarantee.
-- The earlier before-trigger is redundant and is removed on re-run.
drop trigger if exists guard_one_open_shift on public.time_entries;
drop function if exists public.guard_one_open_shift();

-- Table-level SELECT still exposes every column, so drop it and grant the
-- operational columns only. Contract value and budget stay on the CEO RPCs.
revoke select on public.jobs from authenticated, anon;
grant select (
  id, name, location, active, bid_id, created_at, job_no, client, description,
  status, pm_id, super_id, start_date, end_date, prevailing_wage, updated_at
) on public.jobs to authenticated;
create or replace function public.job_contract_fields(pid uuid)
returns table (contract_value numeric, budget numeric)
language sql stable security definer set search_path = public as $$
  select j.contract_value, j.budget from public.jobs j
  where j.id = pid and public.is_confidential_officer()
$$;
create or replace function public.job_contract_list()
returns table (id uuid, contract_value numeric, budget numeric)
language sql stable security definer set search_path = public as $$
  select j.id, j.contract_value, j.budget from public.jobs j
  where public.is_confidential_officer()
$$;
grant execute on function public.job_contract_fields(uuid), public.job_contract_list() to authenticated;

-- ---------- Expiry reminders include DIR registrations ----------
create or replace function public.send_expiry_reminders() returns integer
language plpgsql security definer set search_path = public as $$
declare d record; stage int; sent int := 0; days int; who text; access text; exp date;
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
      if d.category in ('Identification','Employment Agreement / Contract','Onboarding','Personnel Record') then
        perform public.notify_roles(array['admin'], 'compliance',
          case when days <= 0 then 'Expired personnel document' else 'Personnel document expires in ' || days || ' days' end,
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

  for d in select * from public.dir_registrations
            where coalesce(confirmed_renewal_on, expires_on) is not null
              and coalesce(confirmed_renewal_on, expires_on) <= current_date + 60 loop
    exp := coalesce(d.confirmed_renewal_on, d.expires_on);
    days := exp - (now() at time zone 'America/Los_Angeles')::date;
    stage := case when days <= 0 then 0 when days <= 7 then 7 when days <= 30 then 30 else 60 end;
    if stage < coalesce(d.reminder_stage, 999) then
      perform public.notify_roles(array['admin','executive','finance'], 'compliance',
        case when days <= 0 then 'DIR registration expired: ' else 'DIR registration expires in ' || days || ' days: ' end || d.registration_no,
        concat_ws(' · ', d.legal_name, 'expiry ' || to_char(exp, 'Mon DD, YYYY')), '/office/dir');
      update public.dir_registrations set reminder_stage = stage, reminded_at = now() where id = d.id;
      sent := sent + 1;
    end if;
  end loop;
  return sent;
end $$;

-- Punch corrections still void and replace. Only the administrator/CEO with two-factor.
create or replace function public.admin_correct_punch(
  p_entry uuid, p_clock_in timestamptz, p_clock_out timestamptz, p_break_minutes integer, p_reason text)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare o public.time_entries; n public.time_entries; c uuid;
begin
  if not (public.has_role(array['admin']) and public.is_aal2()) then
    raise exception 'Only an administrator with two-factor can correct a punch' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'Say why the punch is being corrected'; end if;
  if p_clock_in is null or p_clock_out is null then raise exception 'Enter both clock-in and clock-out'; end if;
  if p_clock_out <= p_clock_in then raise exception 'Clock-out must be after clock-in'; end if;
  if p_clock_out - p_clock_in > interval '24 hours' then raise exception 'A punch cannot be longer than 24 hours'; end if;
  if coalesce(p_break_minutes, 0) < 0 or coalesce(p_break_minutes, 0) * interval '1 minute' >= (p_clock_out - p_clock_in) then
    raise exception 'Break minutes must be zero or more and shorter than the shift';
  end if;
  select * into o from public.time_entries where id = p_entry for update;
  if not found then raise exception 'Punch not found'; end if;
  if o.voided_at is not null then raise exception 'This punch was already replaced by a correction'; end if;
  if o.user_id = auth.uid() then raise exception 'You cannot correct your own punch'; end if;
  perform set_config('crew.trusted_punch', 'on', true);
  insert into public.time_entries (user_id, job_id, job_name, clock_in, clock_out, break_minutes, source, replaces_entry_id, note)
  values (o.user_id, o.job_id, o.job_name, p_clock_in, p_clock_out, coalesce(p_break_minutes, 0), 'Correction', o.id,
          'Office correction: ' || left(trim(p_reason), 300))
  returning * into n;
  update public.time_entries set voided_at = now(), voided_by = auth.uid(),
         void_reason = 'Corrected by office: ' || left(trim(p_reason), 300)
   where id = o.id;
  perform set_config('crew.trusted_punch', 'off', true);
  insert into public.time_corrections (user_id, time_entry_id, kind, requested_clock_in, requested_clock_out, reason,
                                       status, reviewed_by, reviewed_at, review_note, result_entry_id)
  values (o.user_id, o.id, 'Wrong time', p_clock_in, p_clock_out, left(trim(p_reason), 2000),
          'Approved', auth.uid(), now(), 'Corrected by office', n.id)
  returning id into c;
  perform public.notify_user(o.user_id, 'time', 'Your punch was corrected', left(trim(p_reason), 300), '/crew');
  return n;
end $$;

create or replace function public.reopen_timesheet(p_id uuid, p_note text) returns public.timesheets
language plpgsql security definer set search_path = public as $$
declare t public.timesheets;
begin
  if not (public.has_role(array['admin']) and public.is_aal2()) then
    raise exception 'Only an administrator with two-factor can reopen a timesheet';
  end if;
  update public.timesheets set status = 'Rejected', reviewed_by = auth.uid(), reviewed_at = now(),
    review_note = coalesce(nullif(trim(p_note), ''), 'Reopened for corrections'), updated_at = now()
  where id = p_id and status in ('Submitted','Approved') returning * into t;
  if not found then raise exception 'Only submitted or approved (not locked) timesheets can be reopened'; end if;
  perform public.notify_user(t.user_id, 'timesheet', 'Timesheet reopened: week of ' || to_char(t.week_start, 'Mon DD'),
    t.review_note, '/timesheets?week=' || t.week_start);
  return t;
end $$;

-- Confidential employee files: Identification, contracts, onboarding, personnel records.
-- The owner still sees and uploads their own. Other staff need the CEO with two-factor.
-- Certifications and forms stay visible to office staff.
create or replace function public.is_confidential_employee_doc_category(cat text) returns boolean
language sql immutable set search_path = public as $$
  select cat in ('Identification','Employment Agreement / Contract','Onboarding','Personnel Record')
$$;

drop policy if exists "read own or office by kind" on public.employee_documents;
create policy "read own or office by kind" on public.employee_documents for select to authenticated using (
  (owner_id = (select auth.uid()) and (
      ((select public.my_access()) = 'staff' and (select public.is_staff()))
      or (select public.my_access()) = 'former'))
  or (public.is_confidential_employee_doc_category(category) and (select public.is_confidential_officer()))
  or (category in ('Certification','Form') and (select public.is_office()))
);

drop policy if exists "employee docs read" on storage.objects;
create policy "employee docs read" on storage.objects for select to authenticated using (
  bucket_id = 'employee-docs' and exists (
    select 1 from public.employee_documents d
    where d.storage_path = storage.objects.name
      and (
        (d.owner_id = (select auth.uid()) and (
            ((select public.my_access()) = 'staff' and (select public.is_staff()))
            or (select public.my_access()) = 'former'))
        or (public.is_confidential_employee_doc_category(d.category) and (select public.is_confidential_officer()))
        or (d.category in ('Certification','Form') and (select public.is_office()))
      )));

drop policy if exists "employee docs upload" on storage.objects;
create policy "employee docs upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'employee-docs' and exists (
    select 1 from public.employee_documents d
    where d.storage_path = storage.objects.name
      and (
        (d.owner_id = (select auth.uid())
          and d.status = 'Submitted'
          and (select public.my_access()) = 'staff'
          and (select public.is_staff()))
        or (d.category in ('Employment Agreement / Contract','Onboarding','Personnel Record')
            and d.status = 'Accepted'
            and (select public.is_confidential_officer()))
      )));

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
  if public.is_confidential_employee_doc_category(d.category) then
    if not public.is_confidential_officer() then raise exception 'Not allowed'; end if;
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

create or replace function public.office_file_employee_document(
  p_owner uuid, p_category text, p_name text, p_file_name text,
  p_issuer text default null, p_document_number text default null,
  p_issued_on date default null, p_expires_on date default null
) returns public.employee_documents
language plpgsql security definer set search_path = public as $$
declare d public.employee_documents; new_id uuid := gen_random_uuid();
begin
  if (select auth.uid()) is null then raise exception 'Not allowed'; end if;
  if not public.is_confidential_officer() then raise exception 'Not allowed'; end if;
  if p_category not in ('Employment Agreement / Contract','Onboarding','Personnel Record') then
    raise exception 'Choose a contract, onboarding packet, or personnel record';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_owner and p.role <> 'customer') then
    raise exception 'Choose a staff record';
  end if;
  perform set_config('crew.trusted_office_doc', 'on', true);
  insert into public.employee_documents (
    id, owner_id, category, name, issuer, document_number, issued_on, expires_on,
    file_name, storage_path, status, reviewed_by, reviewed_at, review_note
  ) values (
    new_id, p_owner, p_category, p_name, p_issuer, p_document_number, p_issued_on, p_expires_on,
    p_file_name, p_owner::text || '/' || new_id::text || '/' || public.employee_doc_filename(p_file_name),
    'Accepted', (select auth.uid()), now(), 'Filed by the office'
  ) returning * into d;
  perform set_config('crew.trusted_office_doc', 'off', true);
  return d;
end $$;

create or replace function public.on_employee_document() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_confidential_employee_doc_category(new.category) then
    perform public.notify_roles(array['admin'], 'compliance',
      new.category || ' submitted', 'Review it in People or Compliance.', '/office/compliance', new.owner_id);
  else
    perform public.notify_roles(array['admin','executive','finance','project_manager'], 'compliance',
      'Document submitted: ' || new.category, new.name, '/office/compliance', new.owner_id);
  end if;
  return null;
end $$;

-- Direct inserts of another person's punch are the CEO with two-factor.
-- Employees still insert and close their own shifts.
drop policy if exists "admin add punch" on public.time_entries;
create policy "admin add punch" on public.time_entries for insert
  with check (public.has_role(array['admin']) and public.is_aal2());

drop policy if exists "edit own open shift or admin" on public.time_entries;
create policy "edit own open shift or admin" on public.time_entries for update
  using ((user_id = auth.uid() and clock_out is null) or public.is_confidential_officer())
  with check (user_id = auth.uid() or public.is_confidential_officer());

create or replace function public.guard_time_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('crew.trusted_punch', true) = 'on' then return new; end if;
  if tg_op = 'UPDATE' and old.voided_at is not null then
    raise exception 'This punch was replaced by a correction and cannot change';
  end if;
  if public.is_confidential_officer() then
    if tg_op = 'UPDATE' and (
         new.voided_at is distinct from old.voided_at or new.voided_by is distinct from old.voided_by
         or new.replaces_entry_id is distinct from old.replaces_entry_id or new.user_id is distinct from old.user_id) then
      raise exception 'Punches are voided and replaced only through a correction' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and old.clock_out is not null and (
         new.clock_in is distinct from old.clock_in or new.clock_out is distinct from old.clock_out
         or new.break_minutes is distinct from old.break_minutes or new.job_id is distinct from old.job_id) then
      raise exception 'A finished punch is not edited in place. Use Correct punch: it voids this punch and adds a replacement.'
        using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.clock_in := now(); new.clock_out := null; new.break_minutes := 0; new.break_started := null;
  else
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

create or replace function public.lock_timesheets(p_week date) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_payroll_officer() then
    raise exception 'Only an administrator with two-factor can lock payroll';
  end if;
  if p_week + 7 > (now() at time zone 'America/Los_Angeles')::date then raise exception 'You can lock a week only after it ends'; end if;
  update public.timesheets set status = 'Locked', locked_by = auth.uid(), locked_at = now(), updated_at = now()
  where week_start = p_week and status = 'Approved';
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.pay_app_totals(p_id uuid)
returns table (original_contract numeric, change_orders numeric, contract_to_date numeric, completed_to_date numeric,
               retention numeric, earned_less_retention numeric, previous_certificates numeric, current_due numeric, balance_to_finish numeric)
language plpgsql stable security definer set search_path = public as $$
declare a public.pay_apps; j public.jobs; done numeric; stored numeric; prev_done numeric; prev_stored numeric; prev_ret_pct numeric; prev_app uuid;
begin
  if not public.is_confidential_officer() then return; end if;
  select * into a from public.pay_apps where id = p_id;
  if not found then return; end if;
  select * into j from public.jobs where id = a.project_id;
  original_contract := coalesce(j.contract_value, 0);
  select coalesce(sum(amount), 0) into change_orders from public.change_orders where project_id = a.project_id and status = 'Approved';
  contract_to_date := original_contract + change_orders;
  select coalesce(sum(l.this_period), 0) into done from public.pay_app_lines l join public.pay_apps p on p.id = l.pay_app_id
    where p.project_id = a.project_id and p.app_no <= a.app_no;
  select coalesce(sum(stored_materials), 0) into stored from public.pay_app_lines where pay_app_id = a.id;
  completed_to_date := done + stored;
  retention := round(completed_to_date * a.retention_pct / 100, 2);
  earned_less_retention := completed_to_date - retention;
  select id, retention_pct into prev_app, prev_ret_pct from public.pay_apps where project_id = a.project_id and app_no < a.app_no order by app_no desc limit 1;
  if prev_app is null then
    previous_certificates := 0;
  else
    select coalesce(sum(l.this_period), 0) into prev_done from public.pay_app_lines l join public.pay_apps p on p.id = l.pay_app_id
      where p.project_id = a.project_id and p.app_no < a.app_no;
    select coalesce(sum(stored_materials), 0) into prev_stored from public.pay_app_lines where pay_app_id = prev_app;
    previous_certificates := (prev_done + prev_stored) - round((prev_done + prev_stored) * prev_ret_pct / 100, 2);
  end if;
  current_due := earned_less_retention - previous_certificates;
  balance_to_finish := contract_to_date - earned_less_retention;
  return next;
end $$;

create or replace function public.pay_app_advance(p_id uuid, p_to text, p_paid numeric default null, p_paid_at date default null, p_ref text default null)
returns public.pay_apps
language plpgsql security definer set search_path = public as $$
declare a public.pay_apps; t record; pname text;
begin
  select * into a from public.pay_apps where id = p_id for update;
  if not found or not public.is_confidential_officer() then raise exception 'Pay application not found'; end if;
  select name into pname from public.jobs where id = a.project_id;
  if p_to = 'Submitted' then
    if a.status <> 'Draft' then raise exception 'Only a draft can be submitted'; end if;
    if exists (select 1 from public.pay_apps where project_id = a.project_id and app_no < a.app_no and status = 'Draft') then
      raise exception 'Submit the earlier pay applications first';
    end if;
    select * into t from public.pay_app_totals(p_id);
    if t.current_due <= 0 then raise exception 'Nothing is billed on this application'; end if;
    update public.pay_apps set status = 'Submitted', submitted_at = now(), amount_due = t.current_due where id = p_id returning * into a;
    perform public.notify_roles(array['admin'], 'finance', 'Pay app #' || a.app_no || ' submitted: ' || pname,
      to_char(a.amount_due, 'FM$999,999,990.00') || ' due', '/projects/' || a.project_id || '/finance/pay-apps/' || a.id, auth.uid());
  elsif p_to = 'Approved' then
    if a.status <> 'Submitted' then raise exception 'Only a submitted application can be approved'; end if;
    update public.pay_apps set status = 'Approved', approved_at = now() where id = p_id returning * into a;
  elsif p_to = 'Paid' then
    if a.status not in ('Submitted','Approved') then raise exception 'Only a submitted or approved application can be paid'; end if;
    if coalesce(p_paid, 0) <= 0 then raise exception 'Enter the amount received'; end if;
    update public.pay_apps set status = 'Paid', paid_amount = p_paid, paid_at = coalesce(p_paid_at, current_date), payment_ref = nullif(trim(p_ref), '')
      where id = p_id returning * into a;
    perform public.notify_user(j.pm_id, 'finance', 'Payment received: ' || pname, 'Pay app #' || a.app_no || ' · ' || to_char(p_paid, 'FM$999,999,990.00'),
      '/projects/' || a.project_id || '/finance') from public.jobs j where j.id = a.project_id;
  elsif p_to = 'Draft' then
    if a.status <> 'Submitted' then raise exception 'Only a submitted (not approved or paid) application can be reopened'; end if;
    if exists (select 1 from public.pay_apps where project_id = a.project_id and app_no > a.app_no) then
      raise exception 'A later pay application exists; reopen is not allowed';
    end if;
    update public.pay_apps set status = 'Draft', submitted_at = null, amount_due = null where id = p_id returning * into a;
  else
    raise exception 'Unknown step';
  end if;
  return a;
end $$;

drop policy if exists "update own or admin" on public.profiles;
drop policy if exists "update own or confidential officer" on public.profiles;
create policy "update own or confidential officer" on public.profiles for update
  using (id = auth.uid() or public.is_confidential_officer())
  with check (id = auth.uid() or public.is_confidential_officer());

create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_confidential_officer() and (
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

create or replace function public.guard_profile_crew_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_confidential_officer() and (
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

grant execute on function public.safety_record_blocked(), public.is_confidential_officer(), public.can_see_all_projects(),
  public.is_confidential_doc_category(text), public.punch_excluded(uuid),
  public.crew_job_card(uuid), public.staff_directory(),
  public.exclude_time_entry(uuid, text), public.restore_time_entry_hours(uuid, text),
  public.dir_registration_display_status(date, date),
  public.is_payroll_officer(), public.punch_counts_as_open(uuid),
  public.can_review_user(uuid),
  public.admin_correct_punch(uuid, timestamptz, timestamptz, integer, text),
  public.reopen_timesheet(uuid, text),
  public.is_confidential_employee_doc_category(text),
  public.review_employee_document(uuid, text, text),
  public.office_file_employee_document(uuid, text, text, text, text, text, date, date),
  public.lock_timesheets(date), public.pay_app_totals(uuid),
  public.pay_app_advance(uuid, text, numeric, date, text)
  to authenticated;

-- Locked-week wording only. Permissions are unchanged.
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

-- Audit the new exclusion table when the helper exists.
do $$
begin
  if exists (select 1 from pg_proc where proname = 'audit_row') then
    drop trigger if exists audit_time_entry_exclusions on public.time_entry_exclusions;
    create trigger audit_time_entry_exclusions
      after insert or update or delete on public.time_entry_exclusions
      for each row execute function public.audit_row();
  end if;
end $$;
