-- Rosenex Phase 4: project finance. Schedule of values, change orders (signed off through the approvals engine),
-- progress pay applications with retention, payments, job costs. Run once in Supabase after 0004.
begin;

-- ============ Time: admins/executives can add a missing punch for someone ============
drop policy if exists "admin add punch" on public.time_entries;
create policy "admin add punch" on public.time_entries for insert with check (public.is_admin());

create or replace function public.is_finance() returns boolean
language sql stable security definer set search_path = public as $$ select public.has_role(array['finance','executive','admin']) $$;
grant execute on function public.is_finance() to authenticated;

-- ============ Schedule of values ============
create table if not exists public.sov_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.jobs on delete cascade,
  line_no integer not null check (line_no > 0),
  description text not null check (length(description) between 1 and 300),
  scheduled_value numeric not null check (scheduled_value >= 0),
  created_at timestamptz not null default now(),
  unique (project_id, line_no)
);
alter table public.sov_items enable row level security;
drop policy if exists "office all" on public.sov_items;
create policy "office all" on public.sov_items for all using (public.is_office()) with check (public.is_office());

-- ============ Change orders ============
create table if not exists public.change_orders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.jobs on delete cascade,
  co_no integer not null check (co_no > 0),
  title text not null check (length(title) between 1 and 200),
  description text,
  amount numeric not null,
  days_added integer not null default 0,
  status text not null default 'Draft' check (status in ('Draft','Pending','Approved','Rejected')),
  approval_id uuid references public.approvals on delete set null,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, co_no)
);
alter table public.change_orders enable row level security;
drop policy if exists "office read" on public.change_orders;
drop policy if exists "office draft write" on public.change_orders;
drop policy if exists "office draft update" on public.change_orders;
drop policy if exists "office draft delete" on public.change_orders;
create policy "office read" on public.change_orders for select using (public.is_office());
create policy "office draft write" on public.change_orders for insert with check (public.is_office() and status = 'Draft' and approval_id is null);
create policy "office draft update" on public.change_orders for update using (public.is_office() and status in ('Draft','Rejected'))
  with check (public.is_office());
create policy "office draft delete" on public.change_orders for delete using (public.is_office() and status in ('Draft','Rejected'));

-- Status and approval link only change through submit_change_order and the approval decision.
create or replace function public.change_orders_guard() returns trigger
language plpgsql as $$
begin
  if current_setting('rosenex.co_sync', true) = 'on' then return new; end if;
  if new.status is distinct from old.status or new.approval_id is distinct from old.approval_id then
    if not (old.status = 'Rejected' and new.status = 'Draft' and new.approval_id is null) then
      raise exception 'Change order status changes only through the approval process';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists change_orders_guard on public.change_orders;
create trigger change_orders_guard before update on public.change_orders for each row execute function public.change_orders_guard();

create or replace function public.submit_change_order(p_id uuid) returns public.change_orders
language plpgsql security definer set search_path = public as $$
declare c public.change_orders; aid uuid; pname text;
begin
  if not public.is_office() then raise exception 'Only office staff submit change orders'; end if;
  select * into c from public.change_orders where id = p_id for update;
  if not found then raise exception 'Change order not found'; end if;
  if c.status not in ('Draft','Rejected') then raise exception 'This change order is already %', lower(c.status); end if;
  select name into pname from public.jobs where id = c.project_id;
  insert into public.approvals (kind, title, details, amount, project_id, requested_by)
  values ('Change order', 'CO ' || c.co_no || ' · ' || pname || ': ' || c.title,
          concat_ws(E'\n', c.description, case when c.days_added <> 0 then c.days_added || ' calendar days' end,
                    'Amount: ' || to_char(c.amount, 'FM$999,999,990.00')),
          abs(c.amount), c.project_id, auth.uid())
  returning id into aid;
  perform set_config('rosenex.co_sync', 'on', true);
  update public.change_orders set status = 'Pending', approval_id = aid where id = p_id returning * into c;
  perform set_config('rosenex.co_sync', 'off', true);
  return c;
end $$;
grant execute on function public.submit_change_order(uuid) to authenticated;

-- When the linked approval is decided or cancelled, the change order follows.
create or replace function public.on_approval_decided() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.kind = 'Change order' then
    perform set_config('rosenex.co_sync', 'on', true);
    update public.change_orders set status = case new.status when 'Approved' then 'Approved' when 'Rejected' then 'Rejected' else 'Draft' end,
      approval_id = case when new.status = 'Cancelled' then null else approval_id end
    where approval_id = new.id;
    perform set_config('rosenex.co_sync', 'off', true);
  end if;
  return null;
end $$;
drop trigger if exists approvals_decided on public.approvals;
create trigger approvals_decided after update on public.approvals for each row execute function public.on_approval_decided();

-- ============ Pay applications ============
create table if not exists public.pay_apps (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.jobs on delete cascade,
  app_no integer not null check (app_no > 0),
  period_to date not null,
  retention_pct numeric not null default 5 check (retention_pct between 0 and 20),
  status text not null default 'Draft' check (status in ('Draft','Submitted','Approved','Paid')),
  amount_due numeric,               -- set when submitted (current payment due)
  submitted_at timestamptz, approved_at timestamptz,
  paid_amount numeric, paid_at date, payment_ref text,
  notes text,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, app_no)
);
alter table public.pay_apps enable row level security;
drop policy if exists "office read" on public.pay_apps;
drop policy if exists "office create" on public.pay_apps;
drop policy if exists "office draft edit" on public.pay_apps;
drop policy if exists "office draft delete" on public.pay_apps;
create policy "office read" on public.pay_apps for select using (public.is_office());
create policy "office create" on public.pay_apps for insert with check (public.is_office() and status = 'Draft');
create policy "office draft edit" on public.pay_apps for update using (public.is_office() and status = 'Draft')
  with check (public.is_office() and status = 'Draft');
create policy "office draft delete" on public.pay_apps for delete using (public.is_office() and status = 'Draft');

create table if not exists public.pay_app_lines (
  id uuid primary key default gen_random_uuid(),
  pay_app_id uuid not null references public.pay_apps on delete cascade,
  sov_item_id uuid references public.sov_items on delete restrict,
  change_order_id uuid references public.change_orders on delete restrict,
  this_period numeric not null default 0 check (this_period >= 0),
  stored_materials numeric not null default 0 check (stored_materials >= 0),
  check ((sov_item_id is null) <> (change_order_id is null)),
  unique (pay_app_id, sov_item_id), unique (pay_app_id, change_order_id)
);
alter table public.pay_app_lines enable row level security;
drop policy if exists "office read" on public.pay_app_lines;
drop policy if exists "office draft write" on public.pay_app_lines;
create policy "office read" on public.pay_app_lines for select using (public.is_office());
create policy "office draft write" on public.pay_app_lines for all
  using (public.is_office() and exists (select 1 from public.pay_apps a where a.id = pay_app_id and a.status = 'Draft'))
  with check (public.is_office() and exists (select 1 from public.pay_apps a where a.id = pay_app_id and a.status = 'Draft'));

-- A line can't bill more than its scheduled value (or approved change order amount) across all pay apps.
create or replace function public.pay_app_lines_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare cap numeric; billed numeric; proj uuid; lproj uuid; costatus text;
begin
  select project_id into proj from public.pay_apps where id = new.pay_app_id;
  if new.sov_item_id is not null then
    select scheduled_value, project_id into cap, lproj from public.sov_items where id = new.sov_item_id;
  else
    select amount, project_id, status into cap, lproj, costatus from public.change_orders where id = new.change_order_id;
    if costatus <> 'Approved' then raise exception 'Only approved change orders can be billed'; end if;
  end if;
  if lproj is distinct from proj then raise exception 'That line belongs to another project'; end if;
  select coalesce(sum(l.this_period), 0) into billed from public.pay_app_lines l
    where l.id <> new.id and ((new.sov_item_id is not null and l.sov_item_id = new.sov_item_id)
                           or (new.change_order_id is not null and l.change_order_id = new.change_order_id));
  -- Stored materials on the latest app count toward the cap until they are installed and billed.
  if billed + new.this_period + new.stored_materials > greatest(cap, 0) + 0.005 then
    raise exception 'Billing exceeds the scheduled value for this line (% of %)',
      to_char(billed + new.this_period + new.stored_materials, 'FM$999,999,990.00'), to_char(cap, 'FM$999,999,990.00');
  end if;
  return new;
end $$;
drop trigger if exists pay_app_lines_check on public.pay_app_lines;
create trigger pay_app_lines_check before insert or update on public.pay_app_lines for each row execute function public.pay_app_lines_check();

-- Totals for one pay app in G702 terms (completed and stored to date, retention, previous certificates, due).
create or replace function public.pay_app_totals(p_id uuid)
returns table (original_contract numeric, change_orders numeric, contract_to_date numeric, completed_to_date numeric,
               retention numeric, earned_less_retention numeric, previous_certificates numeric, current_due numeric, balance_to_finish numeric)
language plpgsql stable security definer set search_path = public as $$
declare a public.pay_apps; j public.jobs; done numeric; stored numeric; prev_done numeric; prev_stored numeric; prev_ret_pct numeric; prev_app uuid;
begin
  if not public.is_office() then return; end if;
  select * into a from public.pay_apps where id = p_id;
  if not found then return; end if;
  select * into j from public.jobs where id = a.project_id;
  original_contract := coalesce(j.contract_value, 0);
  select coalesce(sum(amount), 0) into change_orders from public.change_orders where project_id = a.project_id and status = 'Approved';
  contract_to_date := original_contract + change_orders;
  -- Work completed to date = all this_period amounts on this and earlier apps; stored = this app's stored materials only.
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
grant execute on function public.pay_app_totals(uuid) to authenticated;

create or replace function public.pay_app_advance(p_id uuid, p_to text, p_paid numeric default null, p_paid_at date default null, p_ref text default null)
returns public.pay_apps
language plpgsql security definer set search_path = public as $$
declare a public.pay_apps; t record; pname text;
begin
  select * into a from public.pay_apps where id = p_id for update;
  if not found or not public.is_office() then raise exception 'Pay application not found'; end if;
  select name into pname from public.jobs where id = a.project_id;
  if p_to = 'Submitted' then
    if a.status <> 'Draft' then raise exception 'Only a draft can be submitted'; end if;
    if exists (select 1 from public.pay_apps where project_id = a.project_id and app_no < a.app_no and status = 'Draft') then
      raise exception 'Submit the earlier pay applications first';
    end if;
    select * into t from public.pay_app_totals(p_id);
    if t.current_due <= 0 then raise exception 'Nothing is billed on this application'; end if;
    update public.pay_apps set status = 'Submitted', submitted_at = now(), amount_due = t.current_due where id = p_id returning * into a;
    perform public.notify_roles(array['finance','executive','admin'], 'finance', 'Pay app #' || a.app_no || ' submitted: ' || pname,
      to_char(a.amount_due, 'FM$999,999,990.00') || ' due', '/projects/' || a.project_id || '/finance/pay-apps/' || a.id, auth.uid());
  elsif p_to = 'Approved' then
    if not public.is_finance() then raise exception 'Only finance or an executive marks a pay application approved by the owner'; end if;
    if a.status <> 'Submitted' then raise exception 'Only a submitted application can be approved'; end if;
    update public.pay_apps set status = 'Approved', approved_at = now() where id = p_id returning * into a;
  elsif p_to = 'Paid' then
    if not public.is_finance() then raise exception 'Only finance or an executive records payments'; end if;
    if a.status not in ('Submitted','Approved') then raise exception 'Only a submitted or approved application can be paid'; end if;
    if coalesce(p_paid, 0) <= 0 then raise exception 'Enter the amount received'; end if;
    update public.pay_apps set status = 'Paid', paid_amount = p_paid, paid_at = coalesce(p_paid_at, current_date), payment_ref = nullif(trim(p_ref), '')
      where id = p_id returning * into a;
    perform public.notify_user(j.pm_id, 'finance', 'Payment received: ' || pname, 'Pay app #' || a.app_no || ' · ' || to_char(p_paid, 'FM$999,999,990.00'),
      '/projects/' || a.project_id || '/finance') from public.jobs j where j.id = a.project_id;
  elsif p_to = 'Draft' then
    if not public.is_finance() then raise exception 'Only finance or an executive can reopen a pay application'; end if;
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
grant execute on function public.pay_app_advance(uuid, text, numeric, date, text) to authenticated;

-- ============ Job costs ============
create table if not exists public.job_costs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.jobs on delete cascade,
  cost_date date not null default current_date,
  category text not null check (category in ('Labor','Material','Equipment','Subcontract','Trucking','Permits & fees','Other')),
  vendor text, description text,
  amount numeric not null,
  invoice_no text,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists job_costs_project on public.job_costs (project_id, cost_date desc);
alter table public.job_costs enable row level security;
drop policy if exists "office all" on public.job_costs;
create policy "office all" on public.job_costs for all using (public.is_office()) with check (public.is_office());

-- ============ Audit + grants ============
do $$ declare t text; begin
  foreach t in array array['sov_items','change_orders','pay_apps','pay_app_lines','job_costs'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
  end loop;
end $$;
create trigger audit_sov_items after insert or update or delete on public.sov_items for each row execute function public.audit_row();
create trigger audit_change_orders after insert or update or delete on public.change_orders for each row execute function public.audit_row();
create trigger audit_pay_apps after insert or update or delete on public.pay_apps for each row execute function public.audit_row();
create trigger audit_job_costs after insert or update or delete on public.job_costs for each row execute function public.audit_row();
grant select, insert, update, delete on public.sov_items, public.change_orders, public.pay_apps, public.pay_app_lines, public.job_costs to authenticated;
revoke all on public.sov_items, public.change_orders, public.pay_apps, public.pay_app_lines, public.job_costs from anon;

commit;
