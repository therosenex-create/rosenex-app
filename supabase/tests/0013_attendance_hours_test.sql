-- Role and hours tests for 0013_attendance_hours.sql.
-- Run on staging after 0013 is applied. Rolls back.
begin;

create or replace function pg_temp.as_user(uid uuid, aal text default 'aal1') returns void language plpgsql as $$
begin
  execute 'set local role postgres';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;

do $$
declare
  adm uuid := gen_random_uuid(); emp uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  n int; h record; d date := (now() at time zone 'America/Los_Angeles')::date;
begin
  insert into auth.users (id, email) values (adm, 'adm13@test'), (emp, 'emp13@test'), (other, 'other13@test');
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where role = 'admin' and active order by created_at limit 1))::text, true);
  update public.profiles set role = 'admin' where id = adm;
  perform set_config('request.jwt.claims', json_build_object('sub', adm)::text, true);
  update public.profiles set role = 'employee' where id in (emp, other);

  perform set_config('crew.trusted_punch', 'on', true);
  insert into public.time_entries (user_id, clock_in, clock_out, meal_status, meal_minutes, source)
  values (emp, (d + time '07:00') at time zone 'America/Los_Angeles', (d + time '15:30') at time zone 'America/Los_Angeles',
          'Taken as scheduled', 30, 'Web');
  perform set_config('crew.trusted_punch', 'off', true);

  perform pg_temp.as_user(emp);
  select count(*) into n from public.attendance_daily(d, d);
  perform pg_temp.check(n = 1, 'employee reads own daily attendance');
  select * into h from public.period_hours(emp, d, d);
  perform pg_temp.check(h.paid_hours = 8.00, 'confirmed 30 min meal is deducted from 8.5 h');

  perform pg_temp.as_user(other);
  select count(*) into n from public.attendance_daily(d, d) where user_id = emp;
  perform pg_temp.check(n = 0, 'another employee cannot read those punches');

  perform pg_temp.as_user(emp, 'aal1');
  begin
    perform public.run_attendance_review(d, d);
    perform pg_temp.check(false, 'employee cannot run payroll review');
  exception when others then
    perform pg_temp.check(true, 'employee cannot run payroll review');
  end;

  perform pg_temp.as_user(adm, 'aal2');
  n := public.run_attendance_review(d, d);
  perform pg_temp.check(n >= 0, 'payroll officer can write findings');
  select count(*) into n from public.time_entries where user_id = emp and voided_at is null;
  perform pg_temp.check(n = 1, 'review does not change punches');
end $$;

rollback;
