-- Phase 3 timesheet + approvals test. Safe to run on the live DB: it ends with an exception, so everything rolls back.
do $$
declare
  r text[] := '{}';
  ex uuid := gen_random_uuid(); pm uuid := gen_random_uuid(); em uuid := gen_random_uuid();
  fi uuid := gen_random_uuid(); cu uuid := gen_random_uuid();
  lw date := public.pacific_week(now()) - 7;
  ts public.timesheets; a1 uuid; a2 uuid; ent uuid; n int; t text; i int; jid uuid;
begin
  insert into public.staff_invites (email, role, full_name) values
    ('zz-ex@test.invalid','executive','ZZ Exec'), ('zz-pm@test.invalid','project_manager','ZZ PM'),
    ('zz-em@test.invalid','employee','ZZ Crew'), ('zz-fi@test.invalid','finance','ZZ Finance');
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.em, '', now(), '{}'::jsonb, now(), now()
  from (values (ex,'zz-ex@test.invalid'),(pm,'zz-pm@test.invalid'),(em,'zz-em@test.invalid'),(fi,'zz-fi@test.invalid'),(cu,'zz-cu@test.invalid')) as u(id, em);

  -- The crew member is on the PM's project, so the PM is allowed to review their time.
  insert into public.jobs (name, pm_id) values ('ZZ Job site', pm) returning id into jid;
  insert into public.project_members (project_id, user_id) values (jid, em);

  -- Last week's punches for the crew member, entered with the executive's identity (admin path of the punch guard): 10, 13, 9, 9, 9 hours.
  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  for i in 0..4 loop
    insert into public.time_entries (user_id, job_name, clock_in, clock_out, break_minutes)
    values (em, 'ZZ Job', ((lw + i)::timestamp + interval '6 hours') at time zone 'America/Los_Angeles',
            ((lw + i)::timestamp + interval '6 hours' + make_interval(hours => (array[10,13,9,9,9])[i+1])) at time zone 'America/Los_Angeles', 0)
    returning id into ent;
  end loop;

  -- Crew submits.
  perform set_config('request.jwt.claims', json_build_object('sub',em,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select * into ts from public.submit_timesheet(lw, 'ZZ note');
  r := array_append(r, ('submit hours reg/ot/dt=' || ts.regular_hours || '/' || ts.overtime_hours || '/' || ts.double_hours || ' status=' || ts.status)::text);
  begin perform public.submit_timesheet(lw); r := array_append(r, 'double submit=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, ('double submit=blocked: ' || sqlerrm)::text); end;
  begin insert into public.timesheets (user_id, week_start, status) values (em, lw - 7, 'Approved'); r := array_append(r, 'direct insert=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'direct insert=blocked'::text); end;
  begin update public.timesheets set status = 'Approved' where id = ts.id; get diagnostics n = row_count; r := array_append(r, ('direct approve rows=' || n)::text);
  exception when others then r := array_append(r, 'direct approve=blocked'::text); end;
  begin perform public.review_timesheet(ts.id, true, null); r := array_append(r, 'crew self-approve=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'crew self-approve=blocked'::text); end;
  begin perform public.submit_timesheet(public.pacific_week(now()) + 7); r := array_append(r, 'future week=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'future week=blocked'::text); end;
  select count(*) into n from public.week_hours_checked(pm, lw); r := array_append(r, ('crew reads PM hours rows=' || n)::text);
  begin perform public.week_hours(pm, lw); r := array_append(r, 'raw week_hours=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'raw week_hours=blocked'::text); end;
  execute 'reset role';
  select count(*) into n from public.notifications where user_id in (pm, ex) and kind = 'timesheet'; r := array_append(r, ('approvers notified=' || n)::text);

  -- Finance can't approve; PM must give a reason to send back; PM approves.
  perform set_config('request.jwt.claims', json_build_object('sub',fi,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.review_timesheet(ts.id, true, null); r := array_append(r, 'finance approve=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'finance approve=blocked'::text); end;
  select count(*) into n from public.timesheets where id = ts.id; r := array_append(r, ('finance can see sheet=' || n)::text);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',pm,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.review_timesheet(ts.id, false, ''); r := array_append(r, 'reject w/o reason=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'reject w/o reason=blocked'::text); end;
  select * into ts from public.review_timesheet(ts.id, true, null); r := array_append(r, ('pm review -> ' || ts.status)::text);
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = em and title like 'Timesheet approved%'; r := array_append(r, ('crew notified approved=' || n)::text);

  -- A correction after approval sends the week back to Draft.
  -- Punches are never edited in place: the office voids the original and adds a replacement.
  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.admin_correct_punch(ent,
    ((lw + 4)::timestamp + interval '6 hours') at time zone 'America/Los_Angeles',
    ((lw + 4)::timestamp + interval '15 hours') at time zone 'America/Los_Angeles',
    30, 'Add missed meal break');
  execute 'reset role';
  select status into t from public.timesheets where id = ts.id; r := array_append(r, ('after correction status=' || t)::text);
  select count(*) into n from public.notifications where user_id = em and title like 'Resubmit%'; r := array_append(r, ('crew told to resubmit=' || n)::text);

  -- Resubmit, approve, lock.
  perform set_config('request.jwt.claims', json_build_object('sub',em,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select * into ts from public.submit_timesheet(lw);
  r := array_append(r, ('resubmit hours reg/ot/dt=' || ts.regular_hours || '/' || ts.overtime_hours || '/' || ts.double_hours)::text);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',pm,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.review_timesheet(ts.id, true, null);
  begin perform public.lock_timesheets(lw); r := array_append(r, 'pm lock=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'pm lock=blocked'::text); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',fi,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select public.lock_timesheets(lw) into n; r := array_append(r, ('finance locked=' || n)::text);
  begin perform public.lock_timesheets(public.pacific_week(now())); r := array_append(r, 'lock current week=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'lock current week=blocked'::text); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin update public.time_entries set break_minutes = 0 where id = ent; r := array_append(r, 'edit locked week=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'edit locked week=blocked'::text); end;
  begin perform public.reopen_timesheet(ts.id, 'x'); r := array_append(r, 'reopen locked=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'reopen locked=blocked'::text); end;
  execute 'reset role';

  -- Approvals engine.
  perform set_config('request.jwt.claims', json_build_object('sub',em,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.approvals (kind, title, start_date, end_date, requested_by) values ('Time off', 'ZZ vacation', current_date + 10, current_date + 12, em) returning id into a1;
  insert into public.approvals (kind, title, amount, requested_by) values ('Purchase', 'ZZ loader rental', 12000, em) returning id into a2;
  begin insert into public.approvals (kind, title, amount, requested_by) values ('Change order', 'x', 1, em); r := array_append(r, 'crew change order=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'crew change order=blocked'::text); end;
  begin perform public.decide_approval(a1, true, null); r := array_append(r, 'self-approve request=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'self-approve request=blocked'::text); end;
  begin update public.approvals set status = 'Approved' where id = a1; get diagnostics n = row_count; r := array_append(r, ('direct approve request rows=' || n)::text);
  exception when others then r := array_append(r, 'direct approve request=blocked'::text); end;
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = pm and kind = 'approval'; r := array_append(r, ('pm notified (time off only)=' || n)::text);
  select count(*) into n from public.notifications where user_id = ex and kind = 'approval'; r := array_append(r, ('exec notified (both)=' || n)::text);

  perform set_config('request.jwt.claims', json_build_object('sub',pm,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.decide_approval(a2, true, null); r := array_append(r, 'pm approves $12k=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, ('pm approves $12k=blocked: ' || sqlerrm)::text); end;
  perform public.decide_approval(a1, true, 'Enjoy');
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.decide_approval(a2, false, null); r := array_append(r, 'reject w/o reason=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'reject request w/o reason=blocked'::text); end;
  perform public.decide_approval(a2, false, 'Use our own loader');
  execute 'reset role';
  select string_agg(title, ' | ' order by created_at) into t from public.notifications where user_id = em and kind = 'approval';
  r := array_append(r, ('crew decisions=' || coalesce(t, 'none'))::text);
  perform set_config('request.jwt.claims', json_build_object('sub',em,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.cancel_approval(a1); r := array_append(r, 'cancel approved=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'cancel approved=blocked'::text); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',cu,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.approvals; r := array_append(r, ('customer sees approvals=' || n)::text);
  select count(*) into n from public.timesheets; r := array_append(r, ('customer sees timesheets=' || n)::text);
  begin insert into public.approvals (kind, title, requested_by) values ('Other', 'x', cu); r := array_append(r, 'customer request=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'customer request=blocked'::text); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',fi,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.approvals where id in (a1, a2); r := array_append(r, ('finance sees requests=' || n)::text);
  execute 'reset role';
  select count(*) into n from public.audit_log where table_name in ('timesheets','approvals') and row_id in (ts.id::text, a1::text, a2::text);
  r := array_append(r, ('audit rows=' || n)::text);

  raise exception 'TEST RESULTS: %', array_to_string(r, E'\n');
end $$;
