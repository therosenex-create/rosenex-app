-- Role and permission tests for 0007_crew_foundation.sql.
-- Runs inside one transaction and rolls everything back. Every check raises
-- an exception if it fails. In the Supabase SQL editor (live DB), drop the
-- begin/rollback lines and change the final notice to a raise exception, so
-- the whole run rolls back and the result is visible.
begin;

create or replace function pg_temp.as_user(uid uuid, aal text default 'aal1') returns void language plpgsql as $$
begin
  -- SET ROLE persists for the rest of the transaction. set_config('role')
  -- inside a function does not, on stock PostgreSQL.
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
  e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid(); e3 uuid := gen_random_uuid(); e4 uuid := gen_random_uuid();
  yd date := (now() at time zone 'America/Los_Angeles')::date - 1; m1 uuid; m2 uuid; m3 uuid; m4 uuid; m5 uuid;
  job uuid; te public.time_entries; te2 public.time_entries; c public.time_corrections;
  b uuid; d uuid; n int; failed boolean; h record; ws date := '2026-11-30';
begin
  -- People and a project (e1 on the project, e2 not).
  insert into auth.users (id, email) values (adm, 'adm@test'), (fin, 'fin@test'), (pm, 'pm@test'), (e1, 'e1@test'), (e2, 'e2@test'), (e3, 'e3@test'), (e4, 'e4@test');
  -- On a live DB an existing admin must promote the test admin.
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where role = 'admin' and active order by created_at limit 1))::text, true);
  update public.profiles set role = 'admin' where id = adm;
  perform set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);  -- role changes need an admin
  update public.profiles set role = 'finance' where id = fin;
  update public.profiles set role = 'project_manager' where id = pm;
  update public.profiles set role = 'employee' where id in (e1, e2, e3, e4);
  insert into public.jobs (name, pm_id) values ('Test school lot', pm) returning id into job;
  insert into public.project_members (project_id, user_id) values (job, e1);
  perform pg_temp.as_owner();

  -- Clock in; server time wins over a forged time.
  perform pg_temp.as_user(e1);
  insert into public.time_entries (user_id, job_id, clock_in) values (e1, job, now() - interval '5 hours') returning * into te;
  perform pg_temp.check(te.clock_in > now() - interval '1 minute', 'employee cannot backdate a live clock-in');
  perform pg_temp.as_user(e2);
  insert into public.time_entries (user_id, job_id) values (e2, null) returning * into te2;

  -- Visibility.
  perform pg_temp.as_user(e2);
  select count(*) into n from public.time_entries where user_id = e1;
  perform pg_temp.check(n = 0, 'employee cannot see another employee''s punches');
  perform pg_temp.as_user(pm);
  select count(*) into n from public.time_entries where user_id = e1;
  perform pg_temp.check(n = 1, 'project manager sees punches of people on their project');
  select count(*) into n from public.time_entries where user_id = e2;
  perform pg_temp.check(n = 0, 'project manager cannot see people outside their projects');
  perform pg_temp.as_user(fin);
  select count(*) into n from public.time_entries where user_id in (e1, e2);
  perform pg_temp.check(n = 2, 'finance sees all punches');

  -- Originals can't be changed or deleted.
  perform pg_temp.as_user(e1);
  update public.time_entries set clock_in = now() - interval '9 hours' where id = te.id;
  select * into te2 from public.time_entries where id = te.id;
  perform pg_temp.check(te2.clock_in = te.clock_in, 'employee cannot edit their clock-in time');
  perform pg_temp.as_user(adm);
  delete from public.time_entries where id = te.id;
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'nobody can delete a punch, not even an admin');

  -- Correction flow.
  perform pg_temp.as_user(e1);
  update public.time_entries set clock_out = now() where id = te.id;
  insert into public.time_corrections (time_entry_id, kind, requested_clock_in, reason)
    values (te.id, 'Wrong time', te.clock_in - interval '2 hours', 'Forgot to clock in at 6 AM') returning * into c;
  failed := false;
  begin perform public.review_time_correction(c.id, true); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'employee cannot approve their own correction');
  perform pg_temp.as_user(e2);
  failed := false;
  begin perform public.review_time_correction(c.id, true); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'another employee cannot approve a correction');
  perform pg_temp.as_user(pm);
  c := public.review_time_correction(c.id, true, 'OK per foreman');
  perform pg_temp.check(c.status = 'Approved' and c.result_entry_id is not null, 'project manager approves correction');
  perform pg_temp.as_owner();
  select * into te2 from public.time_entries where id = te.id;
  perform pg_temp.check(te2.voided_at is not null and te2.clock_in = te.clock_in, 'original punch kept unchanged and marked voided');
  select * into te2 from public.time_entries where id = c.result_entry_id;
  perform pg_temp.check(te2.replaces_entry_id = te.id and te2.source = 'Correction' and te2.clock_in = te.clock_in - interval '2 hours', 'replacement punch points to the original');
  select count(*) into n from public.audit_log where table_name = 'time_entries' and row_id = te.id::text;
  perform pg_temp.check(n >= 1, 'voiding is written to the audit log');

  -- Offline punches.
  perform pg_temp.as_user(e1);
  te2 := public.record_offline_punch('11111111-1111-1111-1111-111111111111', job, now() - interval '30 hours', now() - interval '22 hours');
  perform pg_temp.check(te2.source = 'Offline' and te2.clock_in < now() - interval '29 hours', 'offline punch keeps the phone''s time');
  perform public.record_offline_punch('11111111-1111-1111-1111-111111111111', job, now() - interval '30 hours', now() - interval '22 hours');
  select count(*) into n from public.time_entries where client_id = '11111111-1111-1111-1111-111111111111';
  perform pg_temp.check(n = 1, 'resending the same offline punch does not duplicate it');
  failed := false;
  begin perform public.record_offline_punch(gen_random_uuid(), job, now() - interval '100 hours', now() - interval '92 hours'); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'offline punch older than 72 hours is refused');
  failed := false;
  begin perform public.record_offline_punch(gen_random_uuid(), job, now() + interval '1 hour', null); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'future offline punch is refused');

  -- California 7th consecutive day: 7 days x 9 hours.
  perform pg_temp.as_owner();
  perform set_config('crew.trusted_punch', 'on', true);
  for n in 0..6 loop
    insert into public.time_entries (user_id, clock_in, clock_out, source)
      values (e2, ((ws + n)::timestamp + time '07:00') at time zone 'America/Los_Angeles',
                  ((ws + n)::timestamp + time '16:00') at time zone 'America/Los_Angeles', 'Admin');
  end loop;
  perform set_config('crew.trusted_punch', 'off', true);
  select * into h from public.week_hours(e2, ws);
  -- Days 1-6: 8 regular + 1 OT each = 48 reg capped at 40 (8 more OT), 6 OT. Day 7: 8 OT + 1 DT.
  perform pg_temp.check(h.regular_hours = 40 and h.overtime_hours = 22 and h.double_hours = 1, format('7th-day overtime (got %s / %s / %s)', h.regular_hours, h.overtime_hours, h.double_hours));

  -- Default meal period 12:00-12:30, confirmed at clock-out.
  perform pg_temp.as_owner();
  perform set_config('crew.trusted_punch', 'on', true);
  insert into public.time_entries (user_id, clock_in, clock_out, source) values
    (e4, (yd + time '07:00') at time zone 'America/Los_Angeles', (yd + time '15:30') at time zone 'America/Los_Angeles', 'Admin') returning id into m1;
  insert into public.time_entries (user_id, clock_in, clock_out, source) values
    (e3, (yd - 1 + time '06:00') at time zone 'America/Los_Angeles', (yd - 1 + time '14:30') at time zone 'America/Los_Angeles', 'Admin') returning id into m2;
  insert into public.time_entries (user_id, clock_in, clock_out, source) values
    (e3, (yd + time '07:00') at time zone 'America/Los_Angeles', (yd + time '15:30') at time zone 'America/Los_Angeles', 'Admin') returning id into m3;
  insert into public.time_entries (user_id, clock_in, clock_out, source) values
    (e3, (yd + time '16:00') at time zone 'America/Los_Angeles', (yd + time '20:00') at time zone 'America/Los_Angeles', 'Admin') returning id into m4;
  perform set_config('crew.trusted_punch', 'off', true);
  select * into h from public.week_hours(e4, public.pacific_week((yd + time '07:00') at time zone 'America/Los_Angeles'));
  perform pg_temp.check(h.regular_hours = 8 and h.overtime_hours = 0.5, 'unconfirmed meal is not deducted (8.5 hours paid)');
  perform pg_temp.as_user(e4);
  update public.time_entries set meal_minutes = 60, meal_status = 'Taken as scheduled' where id = m1;
  select * into te from public.time_entries where id = m1;
  perform pg_temp.check(te.meal_minutes = 0 and te.meal_status = 'Unconfirmed', 'employee cannot set meal minutes directly');
  perform pg_temp.as_user(e3);
  failed := false;
  begin perform public.confirm_meal(m1, 'Taken as scheduled'); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'another employee cannot confirm someone else''s meal');
  perform pg_temp.as_user(e4);
  te := public.confirm_meal(m1, 'Taken as scheduled');
  perform pg_temp.check(te.meal_minutes = 30 and not te.meal_premium
    and (te.meal_start at time zone 'America/Los_Angeles')::time = '12:00', 'one tap confirms the 12:00 to 12:30 meal');
  perform pg_temp.as_owner();
  select * into h from public.week_hours(e4, public.pacific_week((yd + time '07:00') at time zone 'America/Los_Angeles'));
  perform pg_temp.check(h.regular_hours = 8 and h.overtime_hours = 0, '7:00 to 3:30 with confirmed meal = 8.0 hours');
  perform pg_temp.as_user(e3);
  te := public.confirm_meal(m2, 'Taken as scheduled');
  perform pg_temp.check(te.meal_premium and te.meal_premium_reason like '%5th hour%', '6:00 AM start with 12:00 meal is flagged for a meal premium');
  te := public.confirm_meal(m3, 'Not taken', null, null, true, 'Paving crew could not stop');
  perform pg_temp.check(te.meal_premium and te.meal_minutes = 0, 'missed meal: nothing deducted, premium flagged');
  te := public.confirm_meal(m4, 'Taken as scheduled');
  perform pg_temp.check(te.meal_status = 'Not required' and te.meal_minutes = 0, 'shift of 5 hours or less needs no meal');
  failed := false;
  begin perform public.confirm_meal(m3, 'Taken at another time', (yd + time '10:00') at time zone 'America/Los_Angeles', (yd + time '10:15') at time zone 'America/Los_Angeles');
    select meal_premium into failed from public.time_entries where id = m3; exception when others then failed := false; end;
  perform pg_temp.check(failed, 'a 15-minute meal is flagged for a premium');
  perform pg_temp.as_user(fin);
  select count(*) into n from public.notifications where user_id = fin and title = 'Meal premium to review';
  perform pg_temp.check(n >= 2, 'finance is told about meal premiums to pay');
  perform pg_temp.as_user(e4);
  insert into public.time_entries (user_id) values (e4);
  te := public.clock_out_shift('Taken as scheduled');
  perform pg_temp.check(te.clock_out is not null and te.meal_status = 'Not required', 'clock out and confirm in one step');

  -- Payroll documents: 2FA, two-person publish, privacy.
  perform pg_temp.as_user(fin, 'aal1');
  failed := false;
  begin insert into public.payroll_import_batches (doc_type, pay_period_start, pay_period_end, pay_date) values ('Pay stub', '2026-12-01', '2026-12-15', '2026-12-20');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'finance without two-factor cannot start a payroll upload');
  perform pg_temp.as_user(fin, 'aal2');
  insert into public.payroll_import_batches (doc_type, pay_period_start, pay_period_end, pay_date) values ('Pay stub', '2026-12-01', '2026-12-15', '2026-12-20') returning id into b;
  insert into public.payroll_documents (batch_id, doc_type, pay_date, storage_path, file_sha256, retain_until, match_status)
    values (b, 'Pay stub', '2026-12-20', b || '/a.pdf', 'hash-a', '2030-12-20', 'Unmatched') returning id into d;
  failed := false;
  begin perform public.finance_approve_batch(b); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'batch with an unmatched document cannot be approved');
  update public.payroll_documents set employee_id = e1, match_status = 'Matched', match_method = 'Employee number' where id = d;
  failed := false;
  begin insert into public.payroll_documents (batch_id, doc_type, pay_date, storage_path, file_sha256, retain_until)
          values (b, 'Pay stub', '2026-12-20', b || '/dup.pdf', 'hash-a', '2030-12-20'); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'the same PDF cannot be imported twice');
  perform public.finance_approve_batch(b);
  perform pg_temp.as_user(e1);
  select count(*) into n from public.payroll_documents where id = d;
  perform pg_temp.check(n = 0, 'employee cannot see a pay stub before it is published');
  perform pg_temp.as_user(fin, 'aal2');
  failed := false;
  begin perform public.publish_payroll_batch(b); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'finance cannot publish alone (admin approval required)');
  perform pg_temp.as_user(adm, 'aal1');
  failed := false;
  begin perform public.publish_payroll_batch(b); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'admin without two-factor cannot publish');
  perform pg_temp.as_user(adm, 'aal2');
  perform public.publish_payroll_batch(b);
  perform pg_temp.as_user(e1);
  select count(*) into n from public.payroll_documents where id = d;
  perform pg_temp.check(n = 1, 'employee sees their published pay stub');
  select count(*) into n from public.notifications where user_id = e1 and kind = 'payroll' and body not like '%$%';
  perform pg_temp.check(n = 1, 'employee notified, with no amount in the text');
  perform public.log_document_event(d, 'Viewed', 'iPhone test');
  perform pg_temp.as_user(e2);
  select count(*) into n from public.payroll_documents where id = d;
  perform pg_temp.check(n = 0, 'another employee cannot see the pay stub');
  failed := false;
  begin perform public.log_document_event(d, 'Downloaded'); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'another employee cannot open the pay stub');
  perform pg_temp.as_owner();
  insert into storage.objects (bucket_id, name) values ('payroll-docs', b || '/a.pdf');
  perform pg_temp.as_user(e2);
  select count(*) into n from storage.objects where bucket_id = 'payroll-docs';
  perform pg_temp.check(n = 0, 'another employee cannot read the PDF file');
  perform pg_temp.as_user(e1);
  select count(*) into n from storage.objects where bucket_id = 'payroll-docs';
  perform pg_temp.check(n = 1, 'employee can read their own PDF file');
  perform pg_temp.as_user(adm, 'aal2');
  select count(*) into n from public.document_events where document_id = d;
  perform pg_temp.check(n = 2, 'publish and view events recorded');
  update public.payroll_documents set employee_id = e2 where id = d;
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'a published document cannot be reassigned');

  -- Deactivation.
  perform pg_temp.as_user(e2);
  insert into public.device_tokens (token) values ('ExponentPushToken[test-e2]');
  perform pg_temp.as_user(adm, 'aal2');
  perform public.deactivate_employee(e2, current_date);
  perform pg_temp.as_user(e2);
  perform pg_temp.check(not public.is_staff(), 'deactivated employee loses all access at once');
  perform pg_temp.as_owner();
  select count(*) into n from public.device_tokens where user_id = e2 and revoked_at is null;
  perform pg_temp.check(n = 0, 'deactivated employee''s push tokens revoked');

  raise notice 'ALL CREW TESTS PASSED';
end $$;

rollback;
