-- Phase 5 compliance + messaging test. Safe to run on the live DB: it ends with an exception, so everything rolls back.
do $$
declare
  r text[] := '{}';
  ex uuid := gen_random_uuid(); fi uuid := gen_random_uuid(); em uuid := gen_random_uuid(); e2 uuid := gen_random_uuid();
  cu uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  d1 uuid; d2 uuid; d3 uuid; rq uuid; n int; t text;
begin
  insert into public.staff_invites (email, role, full_name) values
    ('zz-ex@test.invalid','executive','ZZ Exec'), ('zz-fi@test.invalid','finance','ZZ Finance'),
    ('zz-em@test.invalid','employee','ZZ Crew'), ('zz-e2@test.invalid','employee','ZZ Crew Two');
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.em, '', now(), '{}'::jsonb, now(), now()
  from (values (ex,'zz-ex@test.invalid'),(fi,'zz-fi@test.invalid'),(em,'zz-em@test.invalid'),(e2,'zz-e2@test.invalid'),
               (cu,'zz-cu@test.invalid'),(c2,'zz-c2@test.invalid')) as u(id, em);

  -- Office records documents.
  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.company_documents (name, category, expires_on) values ('ZZ GL certificate', 'Insurance', current_date + 25) returning id into d1;
  insert into public.company_documents (name, category, holder_id, expires_on) values ('ZZ OSHA 30', 'Certification', em, current_date - 1) returning id into d2;
  insert into public.company_documents (name, category, expires_on) values ('ZZ CSLB license', 'License', current_date + 400) returning id into d3;
  execute 'reset role';

  -- Reminders: anyone may trigger them; each is sent once.
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  select public.send_expiry_reminders() into n; r := array_append(r, ('first run sent (>=2)=' || n)::text);
  select public.send_expiry_reminders() into n; r := array_append(r, ('second run sent=' || n)::text);
  begin select count(*) into n from public.company_documents; r := array_append(r, ('anon reads docs=' || n)::text);
  exception when others then r := array_append(r, 'anon reads docs=blocked'::text); end;
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = fi and kind = 'compliance' and title like '%ZZ%'; r := array_append(r, ('finance notified (2)=' || n)::text);
  select string_agg(title, ' | ') into t from public.notifications where user_id = em and kind = 'compliance'; r := array_append(r, ('crew notified=' || coalesce(t, 'none'))::text);
  select reminder_stage into n from public.company_documents where id = d1; r := array_append(r, ('GL stage=' || n)::text);
  select reminder_stage into n from public.company_documents where id = d3; r := array_append(r, ('license stage (untouched 999)=' || n)::text);

  -- New expiry date resets reminders.
  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  update public.company_documents set expires_on = current_date + 365 where id = d2;
  execute 'reset role';
  select reminder_stage into n from public.company_documents where id = d2; r := array_append(r, ('renewed stage reset=' || n)::text);

  -- Crew sees only their own; can't edit.
  perform set_config('request.jwt.claims', json_build_object('sub',em,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.company_documents where id in (d1, d2, d3); r := array_append(r, ('crew sees docs (own only)=' || n)::text);
  update public.company_documents set expires_on = current_date + 999 where id = d2; get diagnostics n = row_count; r := array_append(r, ('crew edits own doc rows=' || n)::text);
  begin insert into storage.objects (bucket_id, name, owner) values ('company-docs', d2::text || '/x.pdf', em); r := array_append(r, 'crew uploads doc=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'crew uploads doc=blocked'::text); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',e2,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.company_documents where id in (d1, d2, d3); r := array_append(r, ('other crew sees docs=' || n)::text);
  execute 'reset role';

  -- Customer messaging.
  perform set_config('request.jwt.claims', json_build_object('sub',cu,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.bid_requests (customer_id, project_name) values (cu, 'ZZ Parking lot reseal') returning id into rq;
  insert into public.request_messages (request_id, body) values (rq, 'Can you include restriping?');
  select count(*) into n from public.company_documents; r := array_append(r, ('customer sees docs=' || n)::text);
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = ex and title like 'Message from%'; r := array_append(r, ('office notified of message=' || n)::text);
  perform set_config('request.jwt.claims', json_build_object('sub',ex,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.request_messages (request_id, body) values (rq, 'Yes, striping added as alternate 1.');
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = cu and title like 'Rosenex replied%'; r := array_append(r, ('customer notified of reply=' || n)::text);
  perform set_config('request.jwt.claims', json_build_object('sub',c2,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.request_messages where request_id = rq; r := array_append(r, ('other customer sees thread=' || n)::text);
  begin insert into public.request_messages (request_id, body) values (rq, 'spam'); r := array_append(r, 'other customer posts=ALLOWED(BAD)'::text);
  exception when others then r := array_append(r, 'other customer posts=blocked'::text); end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',em,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.request_messages where request_id = rq; r := array_append(r, ('crew sees thread=' || n)::text);
  execute 'reset role';

  raise exception 'TEST RESULTS: %', array_to_string(r, E'\n');
end $$;
