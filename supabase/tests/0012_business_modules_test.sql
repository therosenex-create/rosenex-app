-- Role tests for 0012_business_modules.sql. One transaction, rolled back.
begin;

create or replace function pg_temp.as_user(uid uuid, aal text default 'aal1') returns void language plpgsql as $$
begin
  execute 'set local role postgres';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.as_owner() returns void language plpgsql as $$
begin
  execute 'set local role postgres';
  perform set_config('request.jwt.claims', '', true);
end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;

do $$
declare
  adm uuid := gen_random_uuid(); fin uuid := gen_random_uuid(); pm uuid := gen_random_uuid();
  e1 uuid := gen_random_uuid(); former uuid := gen_random_uuid(); cust uuid := gen_random_uuid();
  job uuid; vend uuid; acct uuid; txn uuid; pay_v uuid; pay_e uuid; bill uuid;
  ecrp uuid; dcase uuid; inc uuid; train uuid; insp uuid; arch uuid;
  contract uuid; n int; failed boolean; path text;
begin
  insert into auth.users (id, email) values
    (adm,'adm12@test'), (fin,'fin12@test'), (pm,'pm12@test'),
    (e1,'e112@test'), (former,'former12@test'), (cust,'cust12@test');
  perform set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);
  update public.profiles set role = 'admin', full_name = 'Admin' where id = adm;
  update public.profiles set role = 'finance', full_name = 'Finance' where id = fin;
  update public.profiles set role = 'project_manager', full_name = 'Pat Manager' where id = pm;
  update public.profiles set role = 'employee', full_name = 'Crew One' where id = e1;
  update public.profiles set role = 'employee', full_name = 'Former Crew' where id = former;
  select id into job from public.jobs limit 1;

  -- Admin without two-factor can keep the books, but not compensation rows.
  perform pg_temp.as_user(adm, 'aal1');
  insert into public.vendors (name, source_system, source_id) values ('Master Halco', 'quickbooks', 'V-148') returning id into vend;
  insert into public.chart_of_accounts (account_number, name, account_type, source_system, source_id)
    values ('1000', 'Operating checking', 'Asset', 'quickbooks', 'A-1') returning id into acct;
  insert into public.financial_transactions (txn_type, txn_date, amount, account_id, vendor_id, project_id, source_system, source_id)
    values ('Expense', current_date, 800.46, acct, vend, job, 'quickbooks', 'TX-1') returning id into txn;
  insert into public.vendor_bills (vendor_id, project_id, bill_date, amount, balance, invoice_no, source_system, source_id)
    values (vend, job, current_date, 800.46, 800.46, 'MH-1', 'quickbooks', 'B-1') returning id into bill;
  insert into public.financial_reports (report_type, as_of, snapshot, source_system, source_id)
    values ('A/P aging', current_date, '{"total":829.46}'::jsonb, 'quickbooks', 'R-AP');
  insert into public.payments (payment_kind, direction, paid_on, amount, vendor_id, project_id, vendor_bill_id, source_system, source_id)
    values ('Vendor payment', 'Out', current_date, 800.46, vend, job, bill, 'quickbooks', 'P-1') returning id into pay_v;
  insert into public.dir_registrations (registration_no, expires_on, source_system, source_id)
    values ('1000000001', current_date + 200, 'drive', 'DIR-REG-1');
  insert into public.dir_ecpr_submissions (project_id, week_ending, status, confirmation_ref, source_system, source_id)
    values (job, current_date, 'Submitted', 'ECPR-1', 'drive', 'ECPR-1') returning id into ecrp;
  insert into public.dir_compliance_cases (case_number, agency, project_id, status, notice_date, source_system, source_id)
    values ('DLSE-2026-1', 'DLSE', job, 'Open', current_date, 'drive', 'CASE-1') returning id into dcase;
  select count(*) into n from public.chart_of_accounts;
  perform pg_temp.check(n = 1, 'an administrator can keep the chart of accounts');
  select count(*) into n from public.payments where id = pay_v;
  perform pg_temp.check(n = 1, 'an administrator can record a vendor payment');
  select count(*) into n from public.dir_ecpr_submissions where id = ecrp;
  perform pg_temp.check(n = 1, 'an administrator can record an eCPR submission');

  failed := false;
  begin
    insert into public.payments (payment_kind, direction, paid_on, amount, employee_id)
      values ('Employee payment', 'Out', current_date, 1200, e1);
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'an administrator without two-factor cannot record an employee payment');

  failed := false;
  begin
    insert into public.financial_transactions (txn_type, txn_date, amount, employee_id)
      values ('Payroll Check', current_date, 1200, e1);
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'an administrator without two-factor cannot write a payroll check');

  perform pg_temp.as_user(adm, 'aal2');
  insert into public.payments (payment_kind, direction, paid_on, amount, employee_id, project_id, source_system, source_id)
    values ('Employee payment', 'Out', current_date, 1200, e1, job, 'quickbooks', 'PAY-E-1') returning id into pay_e;
  insert into public.financial_transactions (txn_type, txn_date, amount, employee_id, source_system, source_id)
    values ('Payroll Check', current_date, 1200, e1, 'quickbooks', 'TX-PAY-1');
  select count(*) into n from public.payments where id = pay_e;
  perform pg_temp.check(n = 1, 'an administrator with two-factor can record an employee payment');

  failed := false;
  begin
    insert into public.vendors (name, source_system, source_id) values ('Master Halco again', 'quickbooks', 'V-148');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'the same QuickBooks vendor id cannot be imported twice');

  -- Project manager: safety yes, books no, contracts no.
  perform pg_temp.as_user(pm);
  insert into public.safety_incidents (project_id, employee_id, incident_date, incident_type, severity, description)
    values (job, e1, current_date, 'Near miss', 'Near miss', 'Unsecured ladder') returning id into inc;
  insert into public.safety_training_records (employee_id, course, completed_on, expires_on)
    values (e1, 'OSHA 30', current_date, current_date + 365) returning id into train;
  insert into public.safety_inspections (project_id, inspection_date, inspection_type, result, findings)
    values (job, current_date, 'Jobsite', 'Pass', 'Housekeeping good') returning id into insp;
  insert into public.safety_form_archives (project_id, form_type, form_date, description, storage_path, file_name, source_system, source_id)
    values (job, 'Job hazard analysis', current_date, 'Historical signed JHA', job::text || '/jha.pdf', 'jha.pdf', 'drive', 'SAFE-1')
    returning id into arch;
  select count(*) into n from public.safety_incidents where id = inc;
  perform pg_temp.check(n = 1, 'a project manager can keep the safety incident register');
  select count(*) into n from public.chart_of_accounts;
  perform pg_temp.check(n = 0, 'a project manager cannot read the chart of accounts');
  select count(*) into n from public.payments;
  perform pg_temp.check(n = 0, 'a project manager cannot read payments');
  select count(*) into n from public.dir_compliance_cases;
  perform pg_temp.check(n = 0, 'a project manager cannot read DLSE cases');

  -- Field employee sees none of the new modules.
  perform pg_temp.as_user(e1);
  select count(*) into n from public.vendors; perform pg_temp.check(n = 0, 'a field employee cannot read vendors');
  select count(*) into n from public.chart_of_accounts; perform pg_temp.check(n = 0, 'a field employee cannot read the chart of accounts');
  select count(*) into n from public.financial_transactions; perform pg_temp.check(n = 0, 'a field employee cannot read the ledger');
  select count(*) into n from public.vendor_bills; perform pg_temp.check(n = 0, 'a field employee cannot read bills');
  select count(*) into n from public.financial_reports; perform pg_temp.check(n = 0, 'a field employee cannot read financial reports');
  select count(*) into n from public.payments; perform pg_temp.check(n = 0, 'a field employee cannot read payments');
  select count(*) into n from public.dir_registrations; perform pg_temp.check(n = 0, 'a field employee cannot read DIR registrations');
  select count(*) into n from public.dir_ecpr_submissions; perform pg_temp.check(n = 0, 'a field employee cannot read eCPR submissions');
  select count(*) into n from public.dir_compliance_cases; perform pg_temp.check(n = 0, 'a field employee cannot read DLSE cases');
  select count(*) into n from public.safety_incidents; perform pg_temp.check(n = 0, 'a field employee cannot read the incident register');
  failed := false;
  begin
    insert into public.payments (payment_kind, direction, paid_on, amount, vendor_id) values ('Vendor payment', 'Out', current_date, 10, vend);
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a field employee cannot write a payment');

  -- Customer portal user sees none of the new modules.
  perform pg_temp.as_user(cust);
  select count(*) into n from public.chart_of_accounts; perform pg_temp.check(n = 0, 'a customer cannot read the chart of accounts');
  select count(*) into n from public.payments; perform pg_temp.check(n = 0, 'a customer cannot read payments');
  select count(*) into n from public.dir_ecpr_submissions; perform pg_temp.check(n = 0, 'a customer cannot read eCPR submissions');
  select count(*) into n from public.safety_inspections; perform pg_temp.check(n = 0, 'a customer cannot read inspections');
  failed := false;
  begin
    insert into public.dir_compliance_cases (case_number) values ('CUST-1');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a customer cannot open a DLSE case');

  -- Finance with two-factor can read compensation rows.
  perform pg_temp.as_user(fin, 'aal2');
  select count(*) into n from public.payments where payment_kind = 'Employee payment';
  perform pg_temp.check(n = 1, 'finance with two-factor can read employee payments');
  perform pg_temp.as_user(fin, 'aal1');
  select count(*) into n from public.payments where payment_kind = 'Employee payment';
  perform pg_temp.check(n = 0, 'finance without two-factor cannot read employee payments');
  select count(*) into n from public.payments where payment_kind = 'Vendor payment';
  perform pg_temp.check(n = 1, 'finance without two-factor can still read vendor payments');

  -- Personnel files.
  perform pg_temp.as_user(adm, 'aal1');
  select (public.office_file_employee_document(e1, 'Employment Agreement / Contract', '2026 employment agreement', 'contract.pdf')).id into contract;
  perform pg_temp.as_owner();
  select storage_path into path from public.employee_documents where id = contract;
  perform pg_temp.check(path = e1::text || '/' || contract::text || '/contract.pdf', 'the office-filed contract path is the owner, the document, and the file name');
  insert into storage.objects (bucket_id, name, owner) values ('employee-docs', path, adm);

  perform pg_temp.as_user(e1);
  select count(*) into n from public.employee_documents where id = contract;
  perform pg_temp.check(n = 1, 'the employee can read their own contract');
  select count(*) into n from storage.objects where name = path;
  perform pg_temp.check(n = 1, 'the employee can open their own contract file');

  perform pg_temp.as_user(pm);
  select count(*) into n from public.employee_documents where id = contract;
  perform pg_temp.check(n = 0, 'a project manager cannot read a contract');

  perform pg_temp.as_user(fin);
  select count(*) into n from public.employee_documents where id = contract;
  perform pg_temp.check(n = 1, 'finance can read a contract');

  perform pg_temp.as_user(cust);
  select count(*) into n from public.employee_documents where id = contract;
  perform pg_temp.check(n = 0, 'a customer cannot read a contract');

  -- Former employee keeps entitled documents and stays out of the books.
  perform pg_temp.as_user(adm, 'aal2');
  perform public.office_file_employee_document(former, 'Onboarding', 'New hire packet', 'onboarding.pdf');
  perform public.deactivate_employee(former, current_date);
  perform pg_temp.as_user(former);
  perform pg_temp.check(public.my_access() = 'former', 'the person is a former employee');
  select count(*) into n from public.employee_documents where owner_id = former and category = 'Onboarding';
  perform pg_temp.check(n = 1, 'a former employee still sees their own onboarding packet');
  select count(*) into n from public.payments;
  perform pg_temp.check(n = 0, 'a former employee cannot read the payments ledger');
  select count(*) into n from public.chart_of_accounts;
  perform pg_temp.check(n = 0, 'a former employee cannot read the chart of accounts');
  failed := false;
  begin
    insert into public.employee_documents (owner_id, category, name, file_name)
      values (former, 'Personnel Record', 'After leaving', 'later.pdf');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a former employee cannot upload a new personnel record');

  -- Live safety_forms still require a signature; the archive table does not replace them.
  perform pg_temp.as_owner();
  select count(*) into n from pg_constraint
    where conrelid = 'public.safety_forms'::regclass and conname = 'safety_form_signature';
  perform pg_temp.check(n = 1, 'live safety forms still require a signature');

  raise notice 'ALL BUSINESS MODULE TESTS PASSED';
end $$;

rollback;
