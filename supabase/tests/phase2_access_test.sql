-- Phase 2 access/notification test. Safe to run on the live DB: it ends with an exception, so everything rolls back.
do $$
declare
  r text[] := '{}';
  ex uuid := gen_random_uuid(); pm uuid := gen_random_uuid(); e1 uuid := gen_random_uuid();
  e2 uuid := gen_random_uuid(); cu uuid := gen_random_uuid();
  pa uuid; pb uuid; tk uuid; n int; t text;
begin
  insert into public.staff_invites (email, role, full_name) values
    ('zz-ex@test.invalid','executive','ZZ Exec'), ('zz-pm@test.invalid','project_manager','ZZ PM'),
    ('zz-e1@test.invalid','employee','ZZ Crew One'), ('zz-e2@test.invalid','employee','ZZ Crew Two');
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.em, '', now(), '{}'::jsonb, now(), now()
  from (values (ex,'zz-ex@test.invalid'),(pm,'zz-pm@test.invalid'),(e1,'zz-e1@test.invalid'),(e2,'zz-e2@test.invalid'),(cu,'zz-cu@test.invalid')) as u(id, em);
  select string_agg(role, ',' order by email) into t from public.profiles where id in (ex,pm,e1,e2,cu);
  r := array_append(r, (('roles(cu,e1,e2,ex,pm)=' || t))::text);

  insert into public.jobs (name, status, pm_id, contract_value) values ('ZZ Test School Paving', 'Active', pm, 250000) returning id into pa;
  insert into public.jobs (name, status, contract_value) values ('ZZ Test Lot B', 'On hold', 90000) returning id into pb;
  select string_agg(active::text, ',' order by name) into t from public.jobs where id in (pa,pb);
  r := array_append(r, (('active flags (A,B)=' || t))::text);

  -- exec adds crew one to A
  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.project_members (project_id, user_id, role) values (pa, e1, 'Crew');
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = e1 and title like 'Added to project%';
  r := array_append(r, (('crew1 notified of add=' || n))::text);

  -- crew one
  perform set_config('request.jwt.claims', json_build_object('sub',e1,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.jobs where id in (pa,pb); r := array_append(r, (('crew1 sees projects=' || n))::text);
  select count(*) into n from public.clock_jobs() c where c.id in (pa,pb); r := array_append(r, (('crew1 clock list (A only)=' || n))::text);
  execute 'reset role';

  -- crew two (not a member)
  perform set_config('request.jwt.claims', json_build_object('sub',e2,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.jobs where id in (pa,pb); r := array_append(r, (('crew2 sees projects=' || n))::text);
  select count(*) into n from public.clock_jobs() c where c.id = pa; r := array_append(r, (('crew2 can clock into A=' || n))::text);
  execute 'reset role';

  -- customer
  perform set_config('request.jwt.claims', json_build_object('sub',cu,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.jobs where id in (pa,pb); r := array_append(r, (('customer sees projects=' || n))::text);
  select count(*) into n from public.clock_jobs(); r := array_append(r, (('customer clock list=' || n))::text);
  execute 'reset role';

  -- PM creates a task for crew one
  perform set_config('request.jwt.claims', json_build_object('sub',pm,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.tasks (project_id, title, assignee_id, created_by, due_date, priority)
    values (pa, 'ZZ Crack seal north lot', e1, pm, current_date + 3, 'High') returning id into tk;
  select count(*) into n from public.jobs where id in (pa,pb); r := array_append(r, (('pm sees projects=' || n))::text);
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = e1 and kind = 'task'; r := array_append(r, (('crew1 notified of task=' || n))::text);

  -- crew one: can't rename, can complete, can comment, can file report
  perform set_config('request.jwt.claims', json_build_object('sub',e1,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin update public.tasks set title = 'hacked' where id = tk; r := array_append(r, ('crew1 rename=ALLOWED(BAD)')::text);
  exception when others then r := array_append(r, ('crew1 rename=blocked')::text); end;
  update public.tasks set status = 'Done' where id = tk;
  insert into public.task_comments (task_id, body) values (tk, 'Done, 2 crew 4 hrs');
  insert into public.daily_reports (project_id, work_performed, crew_count, crew_hours) values (pa, 'Crack sealed north lot', 2, 8);
  insert into public.project_files (project_id, path, name, category) values (pa, pa::text || '/zz-photo.jpg', 'zz-photo.jpg', 'Photo');
  begin insert into public.project_files (project_id, path, name) values (pb, pb::text || '/x.pdf', 'x.pdf'); r := array_append(r, ('crew1 file on B=ALLOWED(BAD)')::text);
  exception when others then r := array_append(r, ('crew1 file on B=blocked')::text); end;
  begin insert into storage.objects (bucket_id, name, owner) values ('project-files', pa::text || '/zz.jpg', e1); r := array_append(r, ('crew1 storage upload A=ok')::text);
  exception when others then r := array_append(r, (('crew1 storage upload A=ERR ' || sqlerrm))::text); end;
  begin insert into storage.objects (bucket_id, name, owner) values ('project-files', pb::text || '/zz.jpg', e1); r := array_append(r, ('crew1 storage upload B=ALLOWED(BAD)')::text);
  exception when others then r := array_append(r, ('crew1 storage upload B=blocked')::text); end;
  begin insert into storage.objects (bucket_id, name, owner) values ('project-files', 'not-a-uuid/zz.jpg', e1); r := array_append(r, ('crew1 bad path=ALLOWED(BAD)')::text);
  exception when others then r := array_append(r, (('crew1 bad path=blocked'))::text); end;
  execute 'reset role';
  select status || ' completed_at set=' || (completed_at is not null) into t from public.tasks where id = tk; r := array_append(r, (('task=' || t))::text);
  select string_agg(title, ' | ' order by created_at) into t from public.notifications where user_id = pm; r := array_append(r, (('pm notifications=' || coalesce(t,'none')))::text);

  -- crew two: can't see task/report/files, can't write
  perform set_config('request.jwt.claims', json_build_object('sub',e2,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.tasks where id = tk; r := array_append(r, (('crew2 sees task=' || n))::text);
  select count(*) into n from public.daily_reports where project_id = pa; r := array_append(r, (('crew2 sees reports=' || n))::text);
  select count(*) into n from public.project_files where project_id = pa; r := array_append(r, (('crew2 sees files=' || n))::text);
  begin insert into public.tasks (project_id, title, created_by) values (pa, 'x', e2); r := array_append(r, ('crew2 task on A=ALLOWED(BAD)')::text);
  exception when others then r := array_append(r, ('crew2 task on A=blocked')::text); end;
  begin insert into public.daily_reports (project_id, work_performed) values (pa, 'x'); r := array_append(r, ('crew2 report on A=ALLOWED(BAD)')::text);
  exception when others then r := array_append(r, ('crew2 report on A=blocked')::text); end;
  insert into public.tasks (title, assignee_id, created_by) values ('ZZ personal todo', e2, e2);
  r := array_append(r, ('crew2 personal task=ok')::text);
  execute 'reset role';

  -- customer can't see tasks/reports
  perform set_config('request.jwt.claims', json_build_object('sub',cu,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.tasks; r := array_append(r, (('customer sees tasks=' || n))::text);
  select count(*) into n from public.daily_reports; r := array_append(r, (('customer sees reports=' || n))::text);
  execute 'reset role';

  -- exec sees everything on A
  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.daily_reports where project_id = pa; r := array_append(r, (('exec sees reports=' || n))::text);
  select count(*) into n from public.project_files where project_id = pa; r := array_append(r, (('exec sees files=' || n))::text);
  execute 'reset role';
  select count(*) into n from public.audit_log where table_name = 'tasks' and row_id = tk::text; r := array_append(r, (('task audit rows=' || n))::text);

  raise exception 'TEST RESULTS: %', array_to_string(r, E'\n');
end $$;
