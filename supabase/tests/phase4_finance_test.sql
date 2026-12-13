-- Phase 4 finance test. Safe to run on the live DB: it ends with an exception, so everything rolls back.
do $$
declare
  r text[] := '{}';
  ex uuid := gen_random_uuid(); pm uuid := gen_random_uuid(); fi uuid := gen_random_uuid();
  em uuid := gen_random_uuid(); cu uuid := gen_random_uuid();
  pj uuid; s1 uuid; s2 uuid; s3 uuid; co uuid; app1 uuid; app2 uuid; aid uuid; n int; t text; tt record; c public.change_orders;
begin
  insert into public.staff_invites (email, role, full_name) values
    ('zz-ex@test.invalid','executive','ZZ Exec'), ('zz-pm@test.invalid','project_manager','ZZ PM'),
    ('zz-fi@test.invalid','finance','ZZ Finance'), ('zz-em@test.invalid','employee','ZZ Crew');
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.em, '', now(), '{}'::jsonb, now(), now()
  from (values (ex,'zz-ex@test.invalid'),(pm,'zz-pm@test.invalid'),(fi,'zz-fi@test.invalid'),(em,'zz-em@test.invalid'),(cu,'zz-cu@test.invalid')) as u(id, em);

  -- PM sets up the contract and schedule of values.
  perform set_config('request.jwt.claims', json_build_object('sub',pm,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.jobs (name, client, status, pm_id, contract_value) values ('ZZ Test District Paving', 'ZZ USD', 'Active', pm, 100000) returning id into pj;
  insert into public.sov_items (project_id, line_no, description, scheduled_value) values (pj, 1, 'Mobilization', 20000) returning id into s1;
  insert into public.sov_items (project_id, line_no, description, scheduled_value) values (pj, 2, 'AC overlay', 50000) returning id into s2;
  insert into public.sov_items (project_id, line_no, description, scheduled_value) values (pj, 3, 'Striping', 30000) returning id into s3;
  insert into public.change_orders (project_id, co_no, title, amount) values (pj, 1, 'ZZ added ADA ramp', 10000) returning id into co;
  begin update public.change_orders set status = 'Approved' where id = co; r := array_append(r, 'pm self-approves CO=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'pm self-approves CO=blocked'::text); end;
  select * into c from public.submit_change_order(co); r := array_append(r, ('CO after submit=' || c.status || ' approval linked=' || (c.approval_id is not null))::text);
  aid := c.approval_id;
  begin perform public.decide_approval(aid, true, null); r := array_append(r, 'pm approves own CO=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'pm approves own CO=blocked'::text); end;
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = ex and kind = 'approval'; r := array_append(r, ('exec notified of CO=' || n)::text);

  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.decide_approval(aid, true, 'OK per field directive');
  execute 'reset role';
  select status into t from public.change_orders where id = co; r := array_append(r, ('CO after exec approval=' || t)::text);

  -- Pay app 1.
  perform set_config('request.jwt.claims', json_build_object('sub',pm,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.pay_apps (project_id, app_no, period_to) values (pj, 1, current_date) returning id into app1;
  insert into public.pay_app_lines (pay_app_id, sov_item_id, this_period) values (app1, s1, 20000);
  insert into public.pay_app_lines (pay_app_id, sov_item_id, this_period, stored_materials) values (app1, s2, 10000, 5000);
  begin insert into public.pay_app_lines (pay_app_id, sov_item_id, this_period) values (app1, s3, 40000); r := array_append(r, 'overbill line=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'overbill line=blocked'::text); end;
  insert into public.pay_app_lines (pay_app_id, sov_item_id, this_period) values (app1, s3, 0);
  insert into public.pay_app_lines (pay_app_id, change_order_id, this_period) values (app1, co, 0);
  select * into tt from public.pay_app_totals(app1);
  r := array_append(r, ('app1 contract/completed/ret/prev/due=' || tt.contract_to_date || '/' || tt.completed_to_date || '/' || tt.retention || '/' || tt.previous_certificates || '/' || tt.current_due)::text);
  perform public.pay_app_advance(app1, 'Submitted');
  update public.pay_app_lines set this_period = 1 where pay_app_id = app1 and sov_item_id = s3; get diagnostics n = row_count;
  r := array_append(r, ('edit submitted app rows=' || n)::text);
  begin perform public.pay_app_advance(app1, 'Paid', 1, null, null); r := array_append(r, 'pm records payment=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'pm records payment=blocked'::text); end;
  begin delete from public.sov_items where id = s1; r := array_append(r, 'delete billed SOV=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'delete billed SOV=blocked'::text); end;
  execute 'reset role';
  select amount_due::text into t from public.pay_apps where id = app1; r := array_append(r, ('app1 amount_due=' || t)::text);
  select count(*) into n from public.notifications where user_id = fi and kind = 'finance'; r := array_append(r, ('finance notified=' || n)::text);

  perform set_config('request.jwt.claims', json_build_object('sub',fi,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.pay_app_advance(app1, 'Approved');
  perform public.pay_app_advance(app1, 'Paid', 33250, current_date, 'CHK 1001');
  execute 'reset role';
  select status || ' ' || paid_amount into t from public.pay_apps where id = app1; r := array_append(r, ('app1=' || t)::text);
  select count(*) into n from public.notifications where user_id = pm and title like 'Payment received%'; r := array_append(r, ('pm told payment received=' || n)::text);

  -- Pay app 2: stored materials installed, change order billed.
  perform set_config('request.jwt.claims', json_build_object('sub',pm,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.pay_apps (project_id, app_no, period_to) values (pj, 2, current_date) returning id into app2;
  insert into public.pay_app_lines (pay_app_id, sov_item_id, this_period) values (app2, s1, 0), (app2, s2, 15000), (app2, s3, 0);
  insert into public.pay_app_lines (pay_app_id, change_order_id, this_period) values (app2, co, 10000);
  select * into tt from public.pay_app_totals(app2);
  r := array_append(r, ('app2 completed/ret/prev/due/balance=' || tt.completed_to_date || '/' || tt.retention || '/' || tt.previous_certificates || '/' || tt.current_due || '/' || tt.balance_to_finish)::text);
  insert into public.job_costs (project_id, category, vendor, amount) values (pj, 'Material', 'ZZ Vendor', 18000);
  execute 'reset role';

  -- Crew and customers see no finance data.
  perform set_config('request.jwt.claims', json_build_object('sub',em,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select (select count(*) from public.sov_items where project_id = pj) + (select count(*) from public.pay_apps where project_id = pj)
       + (select count(*) from public.change_orders where project_id = pj) + (select count(*) from public.job_costs where project_id = pj) into n;
  r := array_append(r, ('crew sees finance rows=' || n)::text);
  select count(*) into n from public.pay_app_totals(app1); r := array_append(r, ('crew totals rows=' || n)::text);
  begin insert into public.job_costs (project_id, category, amount) values (pj, 'Other', 1); r := array_append(r, 'crew adds cost=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'crew adds cost=blocked'::text); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',cu,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select (select count(*) from public.pay_apps) + (select count(*) from public.change_orders) into n; r := array_append(r, ('customer sees finance rows=' || n)::text);
  execute 'reset role';
  select count(*) into n from public.audit_log where table_name in ('pay_apps','change_orders','sov_items','job_costs') and changes::text like '%' || pj::text || '%';
  r := array_append(r, ('audit rows=' || n)::text);

  raise exception 'TEST RESULTS: %', array_to_string(r, E'\n');
end $$;
