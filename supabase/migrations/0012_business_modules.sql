-- =====================================================================
-- 0012: Business data modules for accounting, payments, DIR, and safety.
-- =====================================================================
-- Safe on top of 0001-0011. Re-runnable. Do not modify earlier migrations.
-- Do not apply this to production from the app repo. Rosenex reviews it
-- and runs it. This file does not use a service-role key.
--
-- QuickBooks Online Payroll remains the payroll system of record. Nothing
-- here calculates pay. Punches in time_entries are not touched.
--
-- New tables hold the company records that 0001-0011 did not cover:
--   chart of accounts, general-ledger transactions, vendor bills,
--   financial report snapshots, vendors, payments, DIR registrations,
--   eCPR submissions, DLSE / labor-enforcement cases, safety incidents,
--   training, inspections, and an archive of historical signed safety
--   forms. Live safety_forms still require the author's signature.
--
-- Employee documents gain Contract, Onboarding, and Personnel Record
-- categories. Former employees keep read access to their own entitled
-- documents. Existing RLS policies are not weakened.
-- =====================================================================

-- ---------- Access helpers ----------
-- Books: finance, executive, administrator. Field employees and customers
-- never pass. Same roles as is_finance() from 0005.
create or replace function public.is_books_officer() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_finance()
$$;

-- Compensation and payroll-sensitive rows also need a two-factor session,
-- matching is_payroll_officer() from 0007.
create or replace function public.is_comp_officer() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_finance() and public.is_aal2()
$$;

create or replace function public.business_filename(p text) returns text
language sql immutable as $$
  select coalesce(
    nullif(left(regexp_replace(regexp_replace(btrim(coalesce(p, '')), '[^A-Za-z0-9._-]', '_', 'g'), '^\.+', ''), 120), ''),
    'document')
$$;

-- ---------- Vendors ----------
create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  email text check (email is null or length(email) <= 200),
  phone text check (phone is null or length(phone) <= 40),
  notes text check (notes is null or length(notes) <= 2000),
  active boolean not null default true,
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists vendors_source on public.vendors (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists vendors_sha on public.vendors (content_sha256)
  where content_sha256 is not null;
create index if not exists vendors_name on public.vendors (lower(name));

-- ---------- Chart of accounts ----------
create table if not exists public.chart_of_accounts (
  id uuid primary key default gen_random_uuid(),
  account_number text check (account_number is null or length(account_number) <= 40),
  name text not null check (length(btrim(name)) between 1 and 200),
  account_type text not null check (account_type in (
    'Asset','Liability','Equity','Income','Cost of Goods Sold','Expense','Other Income','Other Expense')),
  detail_type text check (detail_type is null or length(detail_type) <= 120),
  parent_id uuid references public.chart_of_accounts on delete set null,
  active boolean not null default true,
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
create unique index if not exists chart_of_accounts_source on public.chart_of_accounts (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists chart_of_accounts_number on public.chart_of_accounts (account_number)
  where account_number is not null;
create index if not exists chart_of_accounts_parent on public.chart_of_accounts (parent_id);

-- ---------- General ledger / financial transactions ----------
create table if not exists public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  txn_type text not null check (txn_type in (
    'Expense','Deposit','Transfer','Check','Journal Entry','Tax Payment',
    'Credit Card Credit','Credit Card Payment','Payment','Invoice','Sales Receipt',
    'Payroll Check','Payroll Adjustment','Bill Payment','Other')),
  txn_date date not null,
  amount numeric not null,
  memo text check (memo is null or length(memo) <= 2000),
  account_id uuid references public.chart_of_accounts on delete restrict,
  split_account_id uuid references public.chart_of_accounts on delete restrict,
  vendor_id uuid references public.vendors on delete set null,
  project_id uuid references public.jobs on delete set null,
  employee_id uuid references public.profiles on delete set null,
  check_number text check (check_number is null or length(check_number) <= 40),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists financial_transactions_source on public.financial_transactions (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists financial_transactions_sha on public.financial_transactions (content_sha256)
  where content_sha256 is not null;
create index if not exists financial_transactions_date on public.financial_transactions (txn_date desc, txn_type);
create index if not exists financial_transactions_account on public.financial_transactions (account_id);
create index if not exists financial_transactions_vendor on public.financial_transactions (vendor_id);
create index if not exists financial_transactions_project on public.financial_transactions (project_id);
create index if not exists financial_transactions_employee on public.financial_transactions (employee_id);

-- ---------- Vendor bills ----------
create table if not exists public.vendor_bills (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors on delete restrict,
  project_id uuid references public.jobs on delete set null,
  bill_date date not null,
  due_date date,
  invoice_no text check (invoice_no is null or length(invoice_no) <= 80),
  amount numeric not null check (amount >= 0),
  balance numeric not null default 0 check (balance >= 0),
  status text not null default 'Open' check (status in ('Open','Partial','Paid','Void')),
  memo text check (memo is null or length(memo) <= 2000),
  storage_path text unique,
  file_name text check (file_name is null or length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_date is null or due_date >= bill_date)
);
create unique index if not exists vendor_bills_source on public.vendor_bills (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists vendor_bills_sha on public.vendor_bills (content_sha256)
  where content_sha256 is not null;
create index if not exists vendor_bills_vendor on public.vendor_bills (vendor_id, bill_date desc);
create index if not exists vendor_bills_project on public.vendor_bills (project_id);
create index if not exists vendor_bills_status on public.vendor_bills (status, due_date);

-- ---------- Financial report snapshots ----------
create table if not exists public.financial_reports (
  id uuid primary key default gen_random_uuid(),
  report_type text not null check (report_type in ('P&L','Balance Sheet','A/R aging','A/P aging')),
  period_start date,
  period_end date,
  as_of date,
  snapshot jsonb not null default '{}'::jsonb,
  storage_path text unique,
  file_name text check (file_name is null or length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (period_end is null or period_start is null or period_end >= period_start)
);
create unique index if not exists financial_reports_source on public.financial_reports (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists financial_reports_sha on public.financial_reports (content_sha256)
  where content_sha256 is not null;
create index if not exists financial_reports_type on public.financial_reports (report_type, created_at desc);

-- ---------- Payments and receipts ----------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  payment_kind text not null check (payment_kind in (
    'Vendor payment','Employee payment','Receipt','Transfer','Other')),
  direction text not null check (direction in ('Out','In')),
  paid_on date not null,
  amount numeric not null check (amount >= 0),
  method text not null default 'Check' check (method in ('Check','ACH','Card','Cash','Other')),
  reference text check (reference is null or length(reference) <= 80),
  memo text check (memo is null or length(memo) <= 2000),
  vendor_id uuid references public.vendors on delete set null,
  employee_id uuid references public.profiles on delete set null,
  project_id uuid references public.jobs on delete set null,
  financial_transaction_id uuid references public.financial_transactions on delete set null,
  vendor_bill_id uuid references public.vendor_bills on delete set null,
  storage_path text unique,
  file_name text check (file_name is null or length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (payment_kind <> 'Vendor payment' or vendor_id is not null),
  check (payment_kind <> 'Employee payment' or employee_id is not null),
  check (payment_kind <> 'Receipt' or direction = 'In')
);
create unique index if not exists payments_source on public.payments (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists payments_sha on public.payments (content_sha256)
  where content_sha256 is not null;
create index if not exists payments_paid_on on public.payments (paid_on desc, payment_kind);
create index if not exists payments_vendor on public.payments (vendor_id);
create index if not exists payments_employee on public.payments (employee_id);
create index if not exists payments_project on public.payments (project_id);

-- ---------- DIR registrations ----------
create table if not exists public.dir_registrations (
  id uuid primary key default gen_random_uuid(),
  registration_no text not null check (length(btrim(registration_no)) between 1 and 80),
  legal_name text check (legal_name is null or length(legal_name) <= 200),
  issued_on date,
  expires_on date,
  status text not null default 'Current' check (status in ('Current','Expired','Pending','Cancelled')),
  notes text check (notes is null or length(notes) <= 2000),
  storage_path text unique,
  file_name text check (file_name is null or length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_on is null or issued_on is null or expires_on >= issued_on)
);
create unique index if not exists dir_registrations_no on public.dir_registrations (registration_no);
create unique index if not exists dir_registrations_source on public.dir_registrations (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists dir_registrations_sha on public.dir_registrations (content_sha256)
  where content_sha256 is not null;

-- ---------- eCPR certified payroll submissions ----------
create table if not exists public.dir_ecpr_submissions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.jobs on delete restrict,
  week_ending date not null,
  status text not null default 'Draft' check (status in (
    'Draft','Submitted','Accepted','Rejected','Amended')),
  confirmation_ref text check (confirmation_ref is null or length(confirmation_ref) <= 120),
  filing_ref text check (filing_ref is null or length(filing_ref) <= 120),
  submitted_at timestamptz,
  notes text check (notes is null or length(notes) <= 2000),
  storage_path text unique,
  file_name text check (file_name is null or length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists dir_ecpr_source on public.dir_ecpr_submissions (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists dir_ecpr_sha on public.dir_ecpr_submissions (content_sha256)
  where content_sha256 is not null;
create unique index if not exists dir_ecpr_week on public.dir_ecpr_submissions (project_id, week_ending, coalesce(filing_ref, ''));
create index if not exists dir_ecpr_project on public.dir_ecpr_submissions (project_id, week_ending desc);

-- ---------- DLSE / labor enforcement cases ----------
create table if not exists public.dir_compliance_cases (
  id uuid primary key default gen_random_uuid(),
  case_number text not null check (length(btrim(case_number)) between 1 and 80),
  agency text not null default 'DLSE' check (agency in ('DLSE','Labor Commissioner','DIR','Other')),
  project_id uuid references public.jobs on delete set null,
  status text not null default 'Open' check (status in (
    'Open','Notice received','Response filed','Hearing','Closed','Settled')),
  notice_date date,
  response_due date,
  response_date date,
  summary text check (summary is null or length(summary) <= 4000),
  storage_path text unique,
  file_name text check (file_name is null or length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists dir_cases_number on public.dir_compliance_cases (case_number);
create unique index if not exists dir_cases_source on public.dir_compliance_cases (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists dir_cases_sha on public.dir_compliance_cases (content_sha256)
  where content_sha256 is not null;
create index if not exists dir_cases_project on public.dir_compliance_cases (project_id);
create index if not exists dir_cases_status on public.dir_compliance_cases (status, response_due);

-- ---------- Safety registers ----------
create table if not exists public.safety_incidents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.jobs on delete set null,
  employee_id uuid references public.profiles on delete set null,
  incident_date date not null,
  incident_type text not null check (incident_type in (
    'Injury','Illness','Near miss','Property damage','Vehicle','Other')),
  severity text not null default 'Recordable' check (severity in (
    'First aid','Recordable','Lost time','Fatality','Near miss')),
  description text not null check (length(btrim(description)) between 1 and 8000),
  corrective_action text check (corrective_action is null or length(corrective_action) <= 4000),
  status text not null default 'Open' check (status in ('Open','Investigating','Closed')),
  storage_path text unique,
  file_name text check (file_name is null or length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists safety_incidents_source on public.safety_incidents (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists safety_incidents_sha on public.safety_incidents (content_sha256)
  where content_sha256 is not null;
create index if not exists safety_incidents_date on public.safety_incidents (incident_date desc);
create index if not exists safety_incidents_project on public.safety_incidents (project_id);
create index if not exists safety_incidents_employee on public.safety_incidents (employee_id);

create table if not exists public.safety_training_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles on delete restrict,
  course text not null check (length(btrim(course)) between 1 and 200),
  provider text check (provider is null or length(provider) <= 200),
  completed_on date not null,
  expires_on date,
  notes text check (notes is null or length(notes) <= 2000),
  storage_path text unique,
  file_name text check (file_name is null or length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_on is null or expires_on >= completed_on)
);
create unique index if not exists safety_training_source on public.safety_training_records (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists safety_training_sha on public.safety_training_records (content_sha256)
  where content_sha256 is not null;
create index if not exists safety_training_employee on public.safety_training_records (employee_id, completed_on desc);
create index if not exists safety_training_expiry on public.safety_training_records (expires_on)
  where expires_on is not null;

create table if not exists public.safety_inspections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.jobs on delete set null,
  inspection_date date not null,
  inspector text check (inspector is null or length(inspector) <= 200),
  inspection_type text not null default 'Jobsite' check (inspection_type in (
    'Jobsite','Equipment','Vehicle','Cal/OSHA','Insurance','Other')),
  result text not null default 'Pass' check (result in ('Pass','Fail','Conditional','Follow-up')),
  findings text check (findings is null or length(findings) <= 8000),
  storage_path text unique,
  file_name text check (file_name is null or length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists safety_inspections_source on public.safety_inspections (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists safety_inspections_sha on public.safety_inspections (content_sha256)
  where content_sha256 is not null;
create index if not exists safety_inspections_date on public.safety_inspections (inspection_date desc);
create index if not exists safety_inspections_project on public.safety_inspections (project_id);

-- Historical signed forms. Live safety_forms still require a signature
-- captured in the app; this table only stores archive files.
create table if not exists public.safety_form_archives (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.jobs on delete set null,
  form_type text not null check (form_type in (
    'Job hazard analysis','Incident','Near miss','Equipment inspection','Other')),
  form_date date,
  description text check (description is null or length(description) <= 2000),
  storage_path text not null unique,
  file_name text not null check (length(file_name) between 1 and 120),
  source_system text check (source_system is null or length(source_system) <= 40),
  source_id text check (source_id is null or length(source_id) <= 120),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists safety_form_archives_source on public.safety_form_archives (source_system, source_id)
  where source_system is not null and source_id is not null;
create unique index if not exists safety_form_archives_sha on public.safety_form_archives (content_sha256)
  where content_sha256 is not null;
create index if not exists safety_form_archives_project on public.safety_form_archives (project_id, form_date desc);

-- ---------- updated_at ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql
set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'vendors','chart_of_accounts','financial_transactions','vendor_bills','payments',
    'dir_registrations','dir_ecpr_submissions','dir_compliance_cases',
    'safety_incidents','safety_training_records','safety_inspections'
  ] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
    execute format('create trigger touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ---------- RLS ----------
alter table public.vendors enable row level security;
alter table public.chart_of_accounts enable row level security;
alter table public.financial_transactions enable row level security;
alter table public.vendor_bills enable row level security;
alter table public.financial_reports enable row level security;
alter table public.payments enable row level security;
alter table public.dir_registrations enable row level security;
alter table public.dir_ecpr_submissions enable row level security;
alter table public.dir_compliance_cases enable row level security;
alter table public.safety_incidents enable row level security;
alter table public.safety_training_records enable row level security;
alter table public.safety_inspections enable row level security;
alter table public.safety_form_archives enable row level security;

-- Books tables: finance / executive / admin. Payroll-type ledger rows
-- also require aal2. Field employees and customers see nothing.
drop policy if exists "books officers" on public.vendors;
create policy "books officers" on public.vendors for all to authenticated
  using ((select public.is_books_officer()))
  with check ((select public.is_books_officer()));

drop policy if exists "books officers" on public.chart_of_accounts;
create policy "books officers" on public.chart_of_accounts for all to authenticated
  using ((select public.is_books_officer()))
  with check ((select public.is_books_officer()));

drop policy if exists "books officers read ledger" on public.financial_transactions;
create policy "books officers read ledger" on public.financial_transactions for select to authenticated
  using (
    (select public.is_books_officer())
    and (
      txn_type not in ('Payroll Check','Payroll Adjustment')
      or (select public.is_aal2())
    )
  );
drop policy if exists "books officers write ledger" on public.financial_transactions;
create policy "books officers write ledger" on public.financial_transactions for insert to authenticated
  with check (
    (select public.is_books_officer())
    and (
      txn_type not in ('Payroll Check','Payroll Adjustment')
      or (select public.is_comp_officer())
    )
  );
drop policy if exists "books officers update ledger" on public.financial_transactions;
create policy "books officers update ledger" on public.financial_transactions for update to authenticated
  using (
    (select public.is_books_officer())
    and (
      txn_type not in ('Payroll Check','Payroll Adjustment')
      or (select public.is_aal2())
    )
  )
  with check (
    (select public.is_books_officer())
    and (
      txn_type not in ('Payroll Check','Payroll Adjustment')
      or (select public.is_comp_officer())
    )
  );
drop policy if exists "books officers delete ledger" on public.financial_transactions;
create policy "books officers delete ledger" on public.financial_transactions for delete to authenticated
  using (
    (select public.is_books_officer())
    and (
      txn_type not in ('Payroll Check','Payroll Adjustment')
      or (select public.is_comp_officer())
    )
  );

drop policy if exists "books officers" on public.vendor_bills;
create policy "books officers" on public.vendor_bills for all to authenticated
  using ((select public.is_books_officer()))
  with check ((select public.is_books_officer()));

drop policy if exists "books officers" on public.financial_reports;
create policy "books officers" on public.financial_reports for all to authenticated
  using ((select public.is_books_officer()))
  with check ((select public.is_books_officer()));

drop policy if exists "books officers read payments" on public.payments;
create policy "books officers read payments" on public.payments for select to authenticated
  using (
    (select public.is_books_officer())
    and (payment_kind <> 'Employee payment' or (select public.is_aal2()))
  );
drop policy if exists "books officers write payments" on public.payments;
create policy "books officers write payments" on public.payments for insert to authenticated
  with check (
    (select public.is_books_officer())
    and (payment_kind <> 'Employee payment' or (select public.is_comp_officer()))
  );
drop policy if exists "books officers update payments" on public.payments;
create policy "books officers update payments" on public.payments for update to authenticated
  using (
    (select public.is_books_officer())
    and (payment_kind <> 'Employee payment' or (select public.is_aal2()))
  )
  with check (
    (select public.is_books_officer())
    and (payment_kind <> 'Employee payment' or (select public.is_comp_officer()))
  );
drop policy if exists "books officers delete payments" on public.payments;
create policy "books officers delete payments" on public.payments for delete to authenticated
  using (
    (select public.is_books_officer())
    and (payment_kind <> 'Employee payment' or (select public.is_comp_officer()))
  );

drop policy if exists "books officers" on public.dir_registrations;
create policy "books officers" on public.dir_registrations for all to authenticated
  using ((select public.is_books_officer()))
  with check ((select public.is_books_officer()));
drop policy if exists "books officers" on public.dir_ecpr_submissions;
create policy "books officers" on public.dir_ecpr_submissions for all to authenticated
  using ((select public.is_books_officer()))
  with check ((select public.is_books_officer()));
drop policy if exists "books officers" on public.dir_compliance_cases;
create policy "books officers" on public.dir_compliance_cases for all to authenticated
  using ((select public.is_books_officer()))
  with check ((select public.is_books_officer()));

-- Safety registers: office staff, including project managers. Field
-- employees keep using live safety_forms and toolbox talks.
drop policy if exists "office safety" on public.safety_incidents;
create policy "office safety" on public.safety_incidents for all to authenticated
  using ((select public.is_office()))
  with check ((select public.is_office()));
drop policy if exists "office safety" on public.safety_training_records;
create policy "office safety" on public.safety_training_records for all to authenticated
  using ((select public.is_office()))
  with check ((select public.is_office()));
drop policy if exists "office safety" on public.safety_inspections;
create policy "office safety" on public.safety_inspections for all to authenticated
  using ((select public.is_office()))
  with check ((select public.is_office()));
drop policy if exists "office safety" on public.safety_form_archives;
create policy "office safety" on public.safety_form_archives for all to authenticated
  using ((select public.is_office()))
  with check ((select public.is_office()));

-- ---------- Employee document categories ----------
do $$
declare c name;
begin
  select con.conname into c from pg_constraint con
  where con.conrelid = 'public.employee_documents'::regclass and con.contype = 'c'
    and pg_get_constraintdef(con.oid) like '%Certification%'
    and pg_get_constraintdef(con.oid) like '%Identification%'
    and pg_get_constraintdef(con.oid) like '%Form%';
  if c is not null then
    execute format('alter table public.employee_documents drop constraint %I', c);
  end if;
end $$;
alter table public.employee_documents drop constraint if exists employee_documents_category_check;
alter table public.employee_documents add constraint employee_documents_category_check
  check (category in (
    'Certification','Identification','Form',
    'Employment Agreement / Contract','Onboarding','Personnel Record'));

-- Restricted personnel files follow the identification rule: the owner
-- (including a former employee) and finance / executive / admin.
drop policy if exists "read own or office by kind" on public.employee_documents;
create policy "read own or office by kind" on public.employee_documents for select to authenticated using (
  (owner_id = (select auth.uid()) and (
      ((select public.my_access()) = 'staff' and (select public.is_staff()))
      or (select public.my_access()) = 'former'))
  or (category in ('Identification','Employment Agreement / Contract','Onboarding','Personnel Record')
      and (select public.has_role(array['finance','executive','admin'])))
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
  and category in (
    'Certification','Identification','Form',
    'Employment Agreement / Contract','Onboarding','Personnel Record')
  and storage_path = owner_id::text || '/' || id::text || '/' || file_name
  and position('/' in file_name) = 0
  and public.employee_doc_can_replace(replaces_id, owner_id)
);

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

  if current_setting('crew.trusted_office_doc', true) = 'on' then
    if new.category not in ('Employment Agreement / Contract','Onboarding','Personnel Record') then
      raise exception 'The office files contracts, onboarding packets, and personnel records this way';
    end if;
    if new.status is distinct from 'Accepted' then
      raise exception 'An office-filed personnel document starts as accepted';
    end if;
    new.review_note := coalesce(new.review_note, 'Filed by the office');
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

create or replace function public.on_employee_document() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.category in ('Identification','Employment Agreement / Contract','Onboarding','Personnel Record') then
    perform public.notify_roles(array['admin','executive','finance'], 'compliance',
      new.category || ' submitted', 'Review it in People or Compliance.', '/office/compliance', new.owner_id);
  else
    perform public.notify_roles(array['admin','executive','finance','project_manager'], 'compliance',
      'Document submitted: ' || new.category, new.name, '/office/compliance', new.owner_id);
  end if;
  return null;
end $$;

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
  if d.category in ('Identification','Employment Agreement / Contract','Onboarding','Personnel Record') then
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

-- Office files a historical contract or personnel record for an employee,
-- including a former employee. The file itself is uploaded afterwards.
create or replace function public.office_file_employee_document(
  p_owner uuid, p_category text, p_name text, p_file_name text,
  p_issuer text default null, p_document_number text default null,
  p_issued_on date default null, p_expires_on date default null
) returns public.employee_documents
language plpgsql security definer set search_path = public as $$
declare d public.employee_documents; new_id uuid := gen_random_uuid();
begin
  if (select auth.uid()) is null then raise exception 'Not allowed'; end if;
  if not public.has_role(array['finance','executive','admin']) then raise exception 'Not allowed'; end if;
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

-- Expiry reminders: personnel files notify finance, same as identification.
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
      if d.category in ('Identification','Employment Agreement / Contract','Onboarding','Personnel Record') then
        perform public.notify_roles(array['admin','executive','finance'], 'compliance',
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
  return sent;
end $$;

-- Storage for employee documents, including the new restricted categories.
drop policy if exists "employee docs read" on storage.objects;
create policy "employee docs read" on storage.objects for select to authenticated using (
  bucket_id = 'employee-docs' and exists (
    select 1 from public.employee_documents d
    where d.storage_path = storage.objects.name
      and (
        (d.owner_id = (select auth.uid()) and (
            ((select public.my_access()) = 'staff' and (select public.is_staff()))
            or (select public.my_access()) = 'former'))
        or (d.category in ('Identification','Employment Agreement / Contract','Onboarding','Personnel Record')
            and (select public.has_role(array['finance','executive','admin'])))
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
            and (select public.has_role(array['finance','executive','admin'])))
      )));

-- ---------- Private buckets for the new modules ----------
insert into storage.buckets (id, name, public) values
  ('finance-docs', 'finance-docs', false),
  ('dir-docs', 'dir-docs', false),
  ('safety-archive', 'safety-archive', false)
on conflict do nothing;

drop policy if exists "finance docs read" on storage.objects;
create policy "finance docs read" on storage.objects for select to authenticated
  using (bucket_id = 'finance-docs' and (select public.is_books_officer()));
drop policy if exists "finance docs upload" on storage.objects;
create policy "finance docs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'finance-docs' and (select public.is_books_officer()));
drop policy if exists "finance docs delete" on storage.objects;
create policy "finance docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'finance-docs' and (select public.is_books_officer()));

drop policy if exists "dir docs read" on storage.objects;
create policy "dir docs read" on storage.objects for select to authenticated
  using (bucket_id = 'dir-docs' and (select public.is_books_officer()));
drop policy if exists "dir docs upload" on storage.objects;
create policy "dir docs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'dir-docs' and (select public.is_books_officer()));
drop policy if exists "dir docs delete" on storage.objects;
create policy "dir docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'dir-docs' and (select public.is_books_officer()));

drop policy if exists "safety archive read" on storage.objects;
create policy "safety archive read" on storage.objects for select to authenticated
  using (bucket_id = 'safety-archive' and (select public.is_office()));
drop policy if exists "safety archive upload" on storage.objects;
create policy "safety archive upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'safety-archive' and (select public.is_office()));
drop policy if exists "safety archive delete" on storage.objects;
create policy "safety archive delete" on storage.objects for delete to authenticated
  using (bucket_id = 'safety-archive' and (select public.is_office()));

-- ---------- Audit ----------
do $$
declare t text;
begin
  foreach t in array array[
    'vendors','chart_of_accounts','financial_transactions','vendor_bills','financial_reports','payments',
    'dir_registrations','dir_ecpr_submissions','dir_compliance_cases',
    'safety_incidents','safety_training_records','safety_inspections','safety_form_archives'
  ] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- ---------- Grants ----------
revoke all on public.vendors, public.chart_of_accounts, public.financial_transactions,
  public.vendor_bills, public.financial_reports, public.payments,
  public.dir_registrations, public.dir_ecpr_submissions, public.dir_compliance_cases,
  public.safety_incidents, public.safety_training_records, public.safety_inspections,
  public.safety_form_archives from anon, authenticated;
grant select, insert, update, delete on public.vendors, public.chart_of_accounts,
  public.financial_transactions, public.vendor_bills, public.financial_reports, public.payments,
  public.dir_registrations, public.dir_ecpr_submissions, public.dir_compliance_cases,
  public.safety_incidents, public.safety_training_records, public.safety_inspections,
  public.safety_form_archives to authenticated;

revoke all on function public.is_books_officer() from public;
revoke all on function public.is_comp_officer() from public;
revoke all on function public.business_filename(text) from public;
revoke all on function public.touch_updated_at() from public;
revoke execute on function public.office_file_employee_document(uuid, text, text, text, text, text, date, date) from public, anon;
grant execute on function public.is_books_officer(), public.is_comp_officer(), public.business_filename(text) to authenticated;
grant execute on function public.office_file_employee_document(uuid, text, text, text, text, text, date, date) to authenticated;
grant execute on function public.guard_employee_document(), public.on_employee_document() to authenticated;
grant execute on function public.review_employee_document(uuid, text, text) to authenticated;
grant execute on function public.send_expiry_reminders() to anon, authenticated;
