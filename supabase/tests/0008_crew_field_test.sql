-- Role and permission tests for 0008_crew_field.sql.
-- One transaction, rolled back. Every check raises if it fails.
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
  adm uuid := gen_random_uuid(); pm uuid := gen_random_uuid(); pm2 uuid := gen_random_uuid();
  e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid(); e3 uuid := gen_random_uuid(); sup uuid := gen_random_uuid();
  job uuid; job2 uuid; n int; failed boolean; row record; te public.time_entries; ts public.timesheets;
  talk uuid; form uuid; doc_h uuid; doc_i uuid; doc_c uuid;
  b1 uuid; d_w2 uuid; d_bad uuid; d_1099 uuid; d_stub uuid; d_w4 uuid; d_w9 uuid; d_payc uuid;
  yd date := (now() at time zone 'America/Los_Angeles')::date - 1;
  ws date := public.pacific_week(now()) - 7;
  sig jsonb := '{"strokes":[[[0.1,0.2],[0.4,0.8],[0.6,0.3]]]}'::jsonb;
begin
  insert into auth.users (id, email) values
    (adm,'adm8@test'), (pm,'pm8@test'), (pm2,'pm28@test'), (e1,'e18@test'), (e2,'e28@test'), (e3,'e38@test'), (sup,'sup8@test');
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where role = 'admin' and active order by created_at limit 1))::text, true);
  update public.profiles set role = 'admin', full_name = 'Admin' where id = adm;
  perform set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);
  update public.profiles set role = 'project_manager', full_name = 'Pat Manager', phone = '619-555-0199' where id = pm;
  update public.profiles set role = 'project_manager', full_name = 'Other Manager' where id = pm2;
  update public.profiles set role = 'employee', full_name = 'Crew One' where id = e1;
  update public.profiles set role = 'employee', full_name = 'Crew Two' where id = e2;
  update public.profiles set role = 'employee', full_name = 'Crew Three' where id = e3;
  update public.profiles set role = 'employee', full_name = 'Site Foreman', phone = '619-555-0100' where id = sup;
  insert into public.jobs (name, location, job_no, pm_id, super_id) values
    ('School lot', '4100 Normal St, San Diego, CA', 'J-8', pm, sup) returning id into job;
  insert into public.jobs (name, pm_id) values ('Other yard', pm2) returning id into job2;
  insert into public.project_members (project_id, user_id) values (job, e1);
  perform pg_temp.as_owner();

  -- Schedule: unpublished is hidden; published shows address and foreman, not the other crew.
  perform pg_temp.as_user(pm);
  insert into public.schedules (user_id, project_id, work_date, start_time, end_time, published_at)
    values (e2, job, current_date, '07:00', '15:30', null);
  perform pg_temp.as_user(e2);
  select count(*) into n from public.schedules where user_id = e2;
  perform pg_temp.check(n = 0, 'unpublished shift is hidden from the employee');
  perform pg_temp.as_user(pm);
  update public.schedules set published_at = now() where user_id = e2;
  perform pg_temp.as_user(e2);
  select * into row from public.my_schedule(current_date, current_date);
  perform pg_temp.check(row.address = '4100 Normal St, San Diego, CA' and row.contact_phone = '619-555-0100'
    and row.contact_role = 'Foreman' and row.project_name = 'School lot', 'schedule returns address and foreman phone');
  perform pg_temp.as_user(e3);
  select count(*) into n from public.my_schedule(current_date, current_date + 7);
  perform pg_temp.check(n = 0, 'another employee does not see the shift');
  perform pg_temp.as_user(pm2);
  select count(*) into n from public.schedules where user_id = e2;
  perform pg_temp.check(n = 0, 'a project manager does not see shifts on someone else''s job');
  perform pg_temp.as_user(pm);
  select count(*) into n from public.schedules where user_id = e2 and project_id = job;
  perform pg_temp.check(n = 1, 'the job project manager sees the shift');

  -- Daily report and photos: scheduled crew, not the whole company.
  perform pg_temp.as_user(e3);
  failed := false;
  begin insert into public.daily_reports (project_id, author_id, work_performed) values (job, e3, 'Should fail');
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'crew not on the job cannot file a daily report');
  perform pg_temp.as_user(e2);
  insert into public.daily_reports (project_id, author_id, work_performed, status) values (job, e2, 'Swept the lot', 'Submitted');
  perform pg_temp.check(true, 'scheduled crew can file a daily report');
  failed := false;
  begin insert into storage.objects (bucket_id, name, owner) values ('project-files', job::text || '/plans/secret.pdf', e2);
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'scheduled crew cannot upload plans');
  insert into storage.objects (bucket_id, name, owner) values ('project-files', job::text || '/photos/lot.jpg', e2);
  insert into public.project_files (project_id, path, name, category) values (job, job::text || '/photos/lot.jpg', 'lot.jpg', 'Photo');
  perform pg_temp.check(true, 'scheduled crew can attach a photo');
  perform pg_temp.as_user(e3);
  select count(*) into n from storage.objects where name like '%/photos/%';
  perform pg_temp.check(n = 0, 'crew off the job cannot read the photo');

  -- Toolbox talk and signatures.
  perform pg_temp.as_user(e1);
  insert into public.toolbox_talks (project_id, topic, hazards, controls) values
    (job, 'Traffic next to the school driveway', 'Backing trucks', 'Spotter and cones') returning id into talk;
  insert into public.toolbox_signatures (talk_id, user_id, signature) values (talk, e1, sig);
  failed := false;
  begin insert into public.toolbox_signatures (talk_id, user_id, signature) values (talk, e1, '{"strokes":[[]]}'::jsonb);
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a second or empty signature is refused');
  failed := false;
  begin
    update public.toolbox_signatures set signature = sig where talk_id = talk;
    get diagnostics n = row_count;
    failed := n = 0;
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a signature cannot be edited');
  perform pg_temp.as_user(e2);
  select count(*) into n from public.toolbox_talks where id = talk;
  perform pg_temp.check(n = 1, 'crew scheduled that day can read the tailgate');
  perform pg_temp.as_user(e3);
  select count(*) into n from public.toolbox_talks where id = talk;
  perform pg_temp.check(n = 0, 'crew off the job cannot read the tailgate');
  perform pg_temp.as_user(pm2);
  select count(*) into n from public.toolbox_talks where id = talk;
  perform pg_temp.check(n = 0, 'another project manager cannot read the tailgate');
  perform pg_temp.as_user(pm);
  select count(*) into n from public.toolbox_signatures where talk_id = talk;
  perform pg_temp.check(n = 1, 'the job project manager can read the sign-in');

  -- Safety forms: author and that job's lead only.
  perform pg_temp.as_user(e1);
  insert into public.safety_forms (project_id, form_type, description, corrective_action, signature) values
    (job, 'Near miss', 'Truck backed without a spotter', 'Stopped work and repeated the tailgate', sig) returning id into form;
  perform pg_temp.as_user(e2);
  select count(*) into n from public.safety_forms where id = form;
  perform pg_temp.check(n = 0, 'another person on the job cannot read someone else''s safety form');
  perform pg_temp.as_user(pm2);
  select count(*) into n from public.safety_forms where id = form;
  perform pg_temp.check(n = 0, 'another project manager cannot read the safety form');
  perform pg_temp.as_user(pm);
  select count(*) into n from public.safety_forms where id = form;
  perform pg_temp.check(n = 1, 'the job project manager can read the safety form');
  perform pg_temp.as_user(e1);
  select count(*) into n from public.safety_forms where id = form;
  perform pg_temp.check(n = 1, 'the author can read their own safety form');
  perform pg_temp.as_owner();
  select count(*) into n from public.notifications where kind = 'safety' and title like 'Near miss%';
  perform pg_temp.check(n >= 1, 'a near miss notifies the office');

  -- Company documents.
  perform pg_temp.as_user(adm);
  insert into public.company_documents (name, category, crew_visible) values ('Employee handbook', 'Handbook', true) returning id into doc_h;
  insert into public.company_documents (name, category, crew_visible) values ('General liability', 'Insurance', true) returning id into doc_i;
  insert into public.company_documents (name, category, holder_id) values ('OSHA 30', 'Certification', e1) returning id into doc_c;
  perform pg_temp.as_owner();
  insert into storage.objects (bucket_id, name) values ('company-docs', doc_h::text || '/handbook.pdf'), ('company-docs', doc_i::text || '/gl.pdf');
  perform pg_temp.as_user(e2);
  select count(*) into n from public.company_documents where id in (doc_h, doc_i, doc_c);
  perform pg_temp.check(n = 1, 'crew sees the handbook and not insurance or someone else''s card');
  select count(*) into n from public.company_documents where id = doc_h;
  perform pg_temp.check(n = 1, 'the visible document is the handbook');
  select count(*) into n from storage.objects where bucket_id = 'company-docs' and name like doc_h::text || '%';
  perform pg_temp.check(n = 1, 'crew can open the handbook file');
  select count(*) into n from storage.objects where bucket_id = 'company-docs' and name like doc_i::text || '%';
  perform pg_temp.check(n = 0, 'crew cannot open an insurance file even if it was marked visible');
  perform pg_temp.as_user(e1);
  select count(*) into n from public.company_documents where id in (doc_h, doc_c);
  perform pg_temp.check(n = 2, 'crew sees the handbook and their own certification');
  select count(*) into n from public.company_documents where id = doc_i;
  perform pg_temp.check(n = 0, 'crew cannot see the insurance record');

  -- Announcements.
  perform pg_temp.as_user(adm);
  insert into public.announcements (title, audience, user_id) values ('Bring your boots', 'Person', e1);
  insert into public.announcements (title, audience, publish_at) values ('Tomorrow only', 'Everyone', now() + interval '2 days');
  insert into public.announcements (title, audience, expires_at) values ('Old news', 'Everyone', now() - interval '1 hour');
  perform pg_temp.as_user(e2);
  select count(*) into n from public.announcements where title in ('Bring your boots', 'Tomorrow only', 'Old news');
  perform pg_temp.check(n = 0, 'crew does not see another person''s note, a future post, or an expired post');
  perform pg_temp.as_user(e1);
  select count(*) into n from public.announcements where title = 'Bring your boots';
  perform pg_temp.check(n = 1, 'the person the note is for can read it');
  perform pg_temp.as_user(adm);
  select count(*) into n from public.announcements where title in ('Tomorrow only', 'Old news');
  perform pg_temp.check(n = 2, 'the office can still see scheduled and expired posts');

  -- Offline punch keeps the phone's time and the meal, and does not duplicate.
  perform pg_temp.as_user(e2);
  te := public.record_offline_shift('22222222-2222-2222-2222-222222222222', job,
    (yd + time '07:00') at time zone 'America/Los_Angeles',
    (yd + time '15:30') at time zone 'America/Los_Angeles',
    null, null, null, null, 'School lot', 'Taken as scheduled', null, null, null);
  perform pg_temp.check(te.source = 'Offline' and te.meal_minutes = 30 and te.meal_status = 'Taken as scheduled',
    'offline shift stores the phone time and the confirmed meal');
  perform public.record_offline_shift('22222222-2222-2222-2222-222222222222', job,
    (yd + time '07:00') at time zone 'America/Los_Angeles',
    (yd + time '15:30') at time zone 'America/Los_Angeles');
  select count(*) into n from public.time_entries where client_id = '22222222-2222-2222-2222-222222222222';
  perform pg_temp.check(n = 1, 'sending the same offline shift again does not duplicate it');
  failed := false;
  begin perform public.record_offline_shift(gen_random_uuid(), job, now() + interval '3 hours', null);
  exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a future offline shift is refused');

  -- Closing a punch that started online keeps the phone's clock-out.
  perform pg_temp.as_user(e1);
  insert into public.time_entries (user_id, job_id) values (e1, job) returning * into te;
  te := public.close_shift_offline(te.id, now() + interval '30 seconds', 32.7, -117.1, 'Not required', null, null, null);
  perform pg_temp.check(te.clock_out > now() + interval '20 seconds' and te.device_clock_out = te.clock_out,
    'offline clock-out keeps the phone time instead of the server time');
  perform pg_temp.as_user(e3);
  failed := false;
  begin perform public.close_shift_offline(te.id, now()); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'someone else cannot close the punch');

  -- Timesheet: only the job's project manager, using the server hour rules.
  perform pg_temp.as_owner();
  perform set_config('crew.trusted_punch', 'on', true);
  insert into public.time_entries (user_id, job_id, clock_in, clock_out, source) values
    (e1, job, (ws::timestamp + time '07:00') at time zone 'America/Los_Angeles',
              (ws::timestamp + time '16:00') at time zone 'America/Los_Angeles', 'Admin');
  perform set_config('crew.trusted_punch', 'off', true);
  perform pg_temp.as_user(e1);
  ts := public.submit_timesheet(ws, 'School lot');
  perform pg_temp.check(ts.status = 'Submitted' and ts.regular_hours = 8 and ts.overtime_hours = 1, 'submit uses the server hour split');
  perform pg_temp.as_user(pm2);
  select count(*) into n from public.week_hours_checked(e1, ws);
  perform pg_temp.check(n = 0, 'another project manager cannot read the hours');
  failed := false;
  begin perform public.review_timesheet(ts.id, true, null); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'another project manager cannot approve the timesheet');
  perform pg_temp.as_user(pm);
  ts := public.review_timesheet(ts.id, true, null);
  perform pg_temp.check(ts.status = 'Approved', 'the job project manager approves the timesheet');

  -- Tax documents follow W-2 vs contractor. Amounts are not stored here.
  perform pg_temp.as_user(adm, 'aal2');
  update public.profiles set worker_class = 'contractor' where id = e2;
  insert into public.payroll_import_batches (doc_type, tax_year) values ('W-2', 2026) returning id into b1;
  insert into public.payroll_documents (batch_id, employee_id, doc_type, tax_year, storage_path, file_sha256, retain_until, match_status, match_method)
    values (b1, e1, 'W-2', 2026, b1::text || '/w2.pdf', 'hash-w2-e1', '2031-01-31', 'Matched', 'Employee number') returning id into d_w2;
  perform public.finance_approve_batch(b1);
  perform public.publish_payroll_batch(b1);
  insert into public.payroll_import_batches (doc_type, tax_year) values ('1099-NEC', 2026) returning id into b1;
  insert into public.payroll_documents (batch_id, employee_id, doc_type, tax_year, storage_path, file_sha256, retain_until, match_status, match_method)
    values (b1, e1, '1099-NEC', 2026, b1::text || '/bad.pdf', 'hash-1099-e1', '2031-01-31', 'Matched', 'Name') returning id into d_bad;
  perform public.finance_approve_batch(b1);
  failed := false;
  begin perform public.publish_payroll_batch(b1); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'a 1099 cannot be published to a W-2 employee');
  insert into public.payroll_import_batches (doc_type, tax_year) values ('1099-NEC', 2026) returning id into b1;
  insert into public.payroll_documents (batch_id, employee_id, doc_type, tax_year, storage_path, file_sha256, retain_until, match_status, match_method)
    values (b1, e2, '1099-NEC', 2026, b1::text || '/1099.pdf', 'hash-1099-e2', '2031-01-31', 'Matched', 'Name') returning id into d_1099;
  perform public.finance_approve_batch(b1);
  perform public.publish_payroll_batch(b1);
  insert into public.payroll_import_batches (doc_type, tax_year) values ('W-4', 2026) returning id into b1;
  insert into public.payroll_documents (batch_id, employee_id, doc_type, tax_year, storage_path, file_sha256, retain_until, match_status, match_method)
    values (b1, e1, 'W-4', 2026, b1::text || '/w4.pdf', 'hash-w4-e1', '2031-01-31', 'Matched', 'Manual') returning id into d_w4;
  perform public.finance_approve_batch(b1);
  perform public.publish_payroll_batch(b1);
  insert into public.payroll_import_batches (doc_type, tax_year) values ('W-9', 2026) returning id into b1;
  insert into public.payroll_documents (batch_id, employee_id, doc_type, tax_year, storage_path, file_sha256, retain_until, match_status, match_method)
    values (b1, e2, 'W-9', 2026, b1::text || '/w9.pdf', 'hash-w9-e2', '2031-01-31', 'Matched', 'Manual') returning id into d_w9;
  perform public.finance_approve_batch(b1);
  perform public.publish_payroll_batch(b1);
  insert into public.payroll_import_batches (doc_type, pay_period_start, pay_period_end, pay_date) values ('Pay stub', '2026-12-01', '2026-12-15', '2026-12-20') returning id into b1;
  insert into public.payroll_documents (batch_id, employee_id, doc_type, pay_date, pay_period_start, pay_period_end, storage_path, file_sha256, retain_until, match_status, match_method)
    values (b1, e3, 'Pay stub', '2026-12-20', '2026-12-01', '2026-12-15', b1::text || '/stub.pdf', 'hash-stub-e3', '2030-12-20', 'Matched', 'Employee number') returning id into d_stub;
  perform public.finance_approve_batch(b1);
  perform public.publish_payroll_batch(b1);
  insert into public.payroll_documents (batch_id, employee_id, doc_type, pay_date, pay_period_start, pay_period_end, storage_path, file_sha256, retain_until, match_status)
    values (b1, e2, 'Pay stub', '2026-12-20', '2026-12-01', '2026-12-15', b1::text || '/stub-c.pdf', 'hash-stub-e2', '2030-12-20', 'Matched') returning id into d_payc;
  perform pg_temp.as_owner();
  update public.payroll_documents set status = 'Published', published_at = now() where id in (d_bad, d_payc);
  insert into storage.objects (bucket_id, name) values
    ('payroll-docs', (select storage_path from public.payroll_documents where id = d_w2)),
    ('payroll-docs', (select storage_path from public.payroll_documents where id = d_bad)),
    ('payroll-docs', (select storage_path from public.payroll_documents where id = d_stub));

  perform pg_temp.as_user(e1);
  select count(*) into n from public.payroll_documents where id in (d_w2, d_w4);
  perform pg_temp.check(n = 2, 'W-2 employee sees their W-2 and W-4');
  select count(*) into n from public.payroll_documents where id in (d_bad, d_1099, d_w9, d_stub);
  perform pg_temp.check(n = 0, 'W-2 employee cannot see a 1099, a W-9, or someone else''s pay stub');
  select count(*) into n from storage.objects where name like '%/bad.pdf';
  perform pg_temp.check(n = 0, 'W-2 employee cannot download a 1099 file');
  select count(*) into n from storage.objects where name like '%/w2.pdf';
  perform pg_temp.check(n = 1, 'W-2 employee can download their own W-2 file');
  perform public.log_document_event(d_w2, 'Downloaded', 'test');
  failed := false;
  begin perform public.log_document_event(d_stub, 'Viewed'); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'W-2 employee cannot open someone else''s pay stub');

  perform pg_temp.as_user(e2);
  select count(*) into n from public.payroll_documents where id in (d_1099, d_w9);
  perform pg_temp.check(n = 2, 'contractor sees their 1099 and W-9');
  select count(*) into n from public.payroll_documents where id in (d_w2, d_w4, d_stub, d_payc);
  perform pg_temp.check(n = 0, 'contractor cannot see W-2s, a W-4, or a pay stub');

  -- Former employee: documents only. Disabled: not even those.
  perform pg_temp.as_user(e3);
  insert into public.time_entries (user_id, job_id) values (e3, job);
  perform pg_temp.as_user(adm, 'aal2');
  perform public.deactivate_employee(e3, current_date);
  perform pg_temp.as_user(e3);
  perform pg_temp.check(not public.is_staff() and public.my_access() = 'former', 'former employee is not staff and can still sign in');
  select count(*) into n from public.payroll_documents where id = d_stub;
  perform pg_temp.check(n = 1, 'former employee can still open their own pay stub');
  select count(*) into n from public.time_entries where user_id = e3;
  perform pg_temp.check(n = 0, 'former employee cannot read punches');
  select count(*) into n from public.schedules;
  perform pg_temp.check(n = 0, 'former employee cannot read the schedule');
  failed := false;
  begin insert into public.time_entries (user_id, job_id) values (e3, job); exception when others then failed := true; end;
  perform pg_temp.check(failed, 'former employee cannot clock in');
  perform pg_temp.as_user(e1);
  select count(*) into n from public.payroll_documents where id = d_stub;
  perform pg_temp.check(n = 0, 'a coworker cannot see the former employee''s pay stub');
  perform pg_temp.as_user(adm, 'aal2');
  perform public.disable_account(e3);
  perform pg_temp.as_user(e3);
  perform pg_temp.check(public.my_access() = 'disabled', 'disabled account is fully locked');
  select count(*) into n from public.payroll_documents where id = d_stub;
  perform pg_temp.check(n = 0, 'a disabled account cannot open pay documents');

  raise notice 'ALL CREW FIELD TESTS PASSED';
end $$;

rollback;
