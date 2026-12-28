-- =====================================================================
-- 0017: GPS-verified attendance and approved project geofences.
-- =====================================================================
-- Additive and re-runnable on top of 0001-0016.
-- Apply on staging only after review. Do not apply this to production
-- from the app repo.
--
-- This file does not:
--   * invent jobsite coordinates
--   * edit or delete punches in place
--   * calculate wages, rates, taxes, or pay
--   * track location except at check-in and check-out
--   * close open shifts
--
-- If a project has no approved boundary, punches are flagged for review
-- and are not marked verified.
-- =====================================================================

alter table public.jobs
  add column if not exists geofence_lat double precision,
  add column if not exists geofence_lng double precision,
  add column if not exists geofence_radius_m numeric,
  add column if not exists geofence_label text,
  add column if not exists geofence_approved_at timestamptz,
  add column if not exists geofence_approved_by uuid references public.profiles(id);

alter table public.time_entries
  add column if not exists in_gps_status text,
  add column if not exists out_gps_status text;

create table if not exists public.attendance_events (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.time_entries(id) on delete restrict,
  user_id uuid not null references public.profiles(id),
  job_id uuid references public.jobs(id) on delete set null,
  job_name text,
  event_kind text not null,
  occurred_at timestamptz not null,
  lat double precision,
  lng double precision,
  accuracy_m numeric,
  gps_status text,
  geofence_lat double precision,
  geofence_lng double precision,
  geofence_radius_m numeric,
  geofence_label text,
  distance_m numeric,
  verified boolean not null default false,
  needs_review boolean not null default true,
  exception_code text,
  detail text,
  created_at timestamptz not null default now(),
  constraint attendance_events_kind check (event_kind in (
    'check_in', 'check_out', 'correction_void', 'duplicate_event', 'location_discrepancy'
  ))
);

create unique index if not exists attendance_events_one_punch_event
  on public.attendance_events (entry_id, event_kind)
  where event_kind in ('check_in', 'check_out', 'correction_void');

create index if not exists attendance_events_user_time
  on public.attendance_events (user_id, occurred_at desc);
create index if not exists attendance_events_review
  on public.attendance_events (needs_review, occurred_at desc);

alter table public.attendance_events enable row level security;

drop policy if exists "own attendance events or ceo" on public.attendance_events;
create policy "own attendance events or ceo" on public.attendance_events
  for select using (user_id = auth.uid() or public.is_confidential_officer());

revoke insert, update, delete on public.attendance_events from anon, authenticated;
grant select on public.attendance_events to authenticated;

create or replace function public.guard_attendance_event() returns trigger
language plpgsql as $$
begin
  raise exception 'Attendance and GPS records are not edited or deleted. A correction voids the punch and keeps the original event.'
    using errcode = '42501';
end $$;

drop trigger if exists attendance_events_immutable on public.attendance_events;
create trigger attendance_events_immutable
  before update or delete on public.attendance_events
  for each row execute function public.guard_attendance_event();

create or replace function public.haversine_m(
  lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision
language sql immutable as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  )));
$$;

create or replace function public.classify_punch_location(
  p_lat double precision, p_lng double precision, p_accuracy numeric, p_gps_status text,
  p_geo_lat double precision, p_geo_lng double precision, p_radius numeric, p_event text)
returns table (verified boolean, needs_review boolean, exception_code text, distance_m numeric, detail text)
language plpgsql immutable as $$
declare dist double precision; status text;
begin
  status := coalesce(nullif(p_gps_status, ''), case when p_lat is not null and p_lng is not null then 'captured' else 'unavailable' end);
  if status = 'permission_denied' then
    return query select false, true, 'permission_denied', null::numeric, 'Location permission disabled';
    return;
  end if;
  if status = 'failed' then
    return query select false, true, 'offline_location_failed', null::numeric, 'Location failed or the phone was offline';
    return;
  end if;
  if status <> 'captured' or p_lat is null or p_lng is null then
    return query select false, true, 'gps_unavailable', null::numeric, 'GPS unavailable';
    return;
  end if;
  if p_geo_lat is null or p_geo_lng is null or p_radius is null or p_radius <= 0 then
    return query select false, true, 'geofence_not_set', null::numeric, 'Geofence not set';
    return;
  end if;
  dist := public.haversine_m(p_lat, p_lng, p_geo_lat, p_geo_lng);
  if p_accuracy is not null and p_accuracy > 150 then
    return query select false, true, 'location_discrepancy', round(dist::numeric, 1), 'Location accuracy needs supervisor review';
    return;
  end if;
  if dist > p_radius then
    return query select false, true,
      case when p_event = 'check_out' then 'check_out_outside' else 'check_in_outside' end,
      round(dist::numeric, 1),
      case when p_event = 'check_out' then 'Check-out outside the jobsite' else 'Check-in outside the jobsite' end;
    return;
  end if;
  return query select true, false, null::text, round(dist::numeric, 1), 'Inside the approved jobsite boundary';
end $$;

create or replace function public.record_attendance_event(
  p_entry public.time_entries, p_kind text, p_at timestamptz,
  p_lat double precision, p_lng double precision, p_accuracy numeric, p_gps_status text)
returns void
language plpgsql security definer set search_path = public as $$
declare j public.jobs; v record;
begin
  if p_entry.job_id is not null then
    select * into j from public.jobs where id = p_entry.job_id;
  end if;
  select * into v from public.classify_punch_location(
    p_lat, p_lng, p_accuracy, p_gps_status,
    j.geofence_lat, j.geofence_lng, j.geofence_radius_m, p_kind);
  begin
    insert into public.attendance_events (
      entry_id, user_id, job_id, job_name, event_kind, occurred_at,
      lat, lng, accuracy_m, gps_status,
      geofence_lat, geofence_lng, geofence_radius_m, geofence_label,
      distance_m, verified, needs_review, exception_code, detail)
    values (
      p_entry.id, p_entry.user_id, p_entry.job_id, p_entry.job_name, p_kind, p_at,
      p_lat, p_lng, p_accuracy, coalesce(p_gps_status, case when p_lat is not null then 'captured' else 'unavailable' end),
      j.geofence_lat, j.geofence_lng, j.geofence_radius_m, j.geofence_label,
      v.distance_m, coalesce(v.verified, false), coalesce(v.needs_review, true), v.exception_code, v.detail);
  exception when unique_violation then
    insert into public.attendance_events (
      entry_id, user_id, job_id, job_name, event_kind, occurred_at,
      lat, lng, accuracy_m, gps_status, verified, needs_review, exception_code, detail)
    values (
      p_entry.id, p_entry.user_id, p_entry.job_id, p_entry.job_name, 'duplicate_event', coalesce(p_at, now()),
      p_lat, p_lng, p_accuracy, p_gps_status, false, true, 'duplicate_event',
      'Duplicate ' || p_kind || ' event. The original attendance record was kept.');
  end;
end $$;

create or replace function public.sync_attendance_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare span double precision;
begin
  if tg_op = 'INSERT' then
    perform public.record_attendance_event(new, 'check_in', new.clock_in, new.in_lat, new.in_lng, new.in_accuracy_m, new.in_gps_status);
    if new.clock_out is not null then
      perform public.record_attendance_event(new, 'check_out', new.clock_out, new.out_lat, new.out_lng, new.out_accuracy_m, new.out_gps_status);
    end if;
  elsif tg_op = 'UPDATE' then
    if old.clock_out is null and new.clock_out is not null then
      perform public.record_attendance_event(new, 'check_out', new.clock_out, new.out_lat, new.out_lng, new.out_accuracy_m, new.out_gps_status);
    end if;
    if old.voided_at is null and new.voided_at is not null and not exists (
      select 1 from public.attendance_events where entry_id = new.id and event_kind = 'correction_void'
    ) then
      insert into public.attendance_events (
        entry_id, user_id, job_id, job_name, event_kind, occurred_at,
        lat, lng, accuracy_m, gps_status, verified, needs_review, exception_code, detail)
      values (
        new.id, new.user_id, new.job_id, new.job_name, 'correction_void', new.voided_at,
        new.in_lat, new.in_lng, new.in_accuracy_m, new.in_gps_status, false, true, null,
        coalesce(new.void_reason, 'Punch voided by a correction. Original GPS is preserved.'))
      ;
    end if;
  end if;

  if new.clock_out is not null and new.in_lat is not null and new.in_lng is not null
     and new.out_lat is not null and new.out_lng is not null then
    span := public.haversine_m(new.in_lat, new.in_lng, new.out_lat, new.out_lng);
    if span > 5000 and not exists (
      select 1 from public.attendance_events
      where entry_id = new.id and event_kind = 'location_discrepancy'
    ) then
      insert into public.attendance_events (
        entry_id, user_id, job_id, job_name, event_kind, occurred_at,
        lat, lng, verified, needs_review, exception_code, detail, distance_m)
      values (
        new.id, new.user_id, new.job_id, new.job_name, 'location_discrepancy', new.clock_out,
        new.out_lat, new.out_lng, false, true, 'location_discrepancy',
        'Check-in and check-out locations need supervisor review', round(span::numeric, 1));
    end if;
  end if;
  return new;
end $$;

drop trigger if exists time_entries_attendance_events on public.time_entries;
create trigger time_entries_attendance_events
  after insert or update on public.time_entries
  for each row execute function public.sync_attendance_events();

-- Preserve already stored punches as attendance events. Punch rows are not changed.
insert into public.attendance_events (
  entry_id, user_id, job_id, job_name, event_kind, occurred_at,
  lat, lng, accuracy_m, gps_status, verified, needs_review, exception_code, detail)
select t.id, t.user_id, t.job_id, t.job_name, 'check_in', t.clock_in,
       t.in_lat, t.in_lng, t.in_accuracy_m,
       case when t.in_lat is not null then 'captured' else 'unavailable' end,
       false, true,
       case when t.in_lat is null then 'gps_unavailable' else 'geofence_not_set' end,
       case when t.in_lat is null then 'GPS unavailable' else 'Geofence not set' end
  from public.time_entries t
 where not exists (
   select 1 from public.attendance_events e where e.entry_id = t.id and e.event_kind = 'check_in'
 );

insert into public.attendance_events (
  entry_id, user_id, job_id, job_name, event_kind, occurred_at,
  lat, lng, accuracy_m, gps_status, verified, needs_review, exception_code, detail)
select t.id, t.user_id, t.job_id, t.job_name, 'check_out', t.clock_out,
       t.out_lat, t.out_lng, t.out_accuracy_m,
       case when t.out_lat is not null then 'captured' else 'unavailable' end,
       false, true,
       case when t.out_lat is null then 'gps_unavailable' else 'geofence_not_set' end,
       case when t.out_lat is null then 'GPS unavailable' else 'Geofence not set' end
  from public.time_entries t
 where t.clock_out is not null
   and not exists (
     select 1 from public.attendance_events e where e.entry_id = t.id and e.event_kind = 'check_out'
   );

create or replace function public.save_project_geofence(
  p_project uuid, p_lat double precision, p_lng double precision, p_radius_m numeric, p_label text)
returns public.jobs
language plpgsql security definer set search_path = public as $$
declare j public.jobs;
begin
  if not public.is_confidential_officer() then
    raise exception 'Only an administrator with two-factor can set an approved jobsite boundary' using errcode = '42501';
  end if;
  if p_lat is null and p_lng is null and p_radius_m is null then
    update public.jobs set
      geofence_lat = null, geofence_lng = null, geofence_radius_m = null,
      geofence_label = null, geofence_approved_at = null, geofence_approved_by = null,
      updated_at = now()
    where id = p_project
    returning * into j;
    if not found then raise exception 'Project not found'; end if;
    insert into public.audit_log (actor_id, action, table_name, row_id, changes)
    values (auth.uid(), 'clear_geofence', 'jobs', p_project::text, jsonb_build_object('label', p_label));
    return j;
  end if;
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'Enter an approved latitude and longitude. Do not guess a jobsite location.';
  end if;
  if p_radius_m is null or p_radius_m < 25 or p_radius_m > 5000 then
    raise exception 'Enter an approved radius between 25 and 5000 meters.';
  end if;
  update public.jobs set
    geofence_lat = p_lat, geofence_lng = p_lng, geofence_radius_m = p_radius_m,
    geofence_label = nullif(left(btrim(coalesce(p_label, '')), 120), ''),
    geofence_approved_at = now(), geofence_approved_by = auth.uid(), updated_at = now()
  where id = p_project
  returning * into j;
  if not found then raise exception 'Project not found'; end if;
  insert into public.audit_log (actor_id, action, table_name, row_id, changes)
  values (auth.uid(), 'approve_geofence', 'jobs', p_project::text,
          jsonb_build_object('lat', p_lat, 'lng', p_lng, 'radius_m', p_radius_m, 'label', j.geofence_label));
  return j;
end $$;

revoke all on function public.save_project_geofence(uuid, double precision, double precision, numeric, text) from public, anon;
grant execute on function public.save_project_geofence(uuid, double precision, double precision, numeric, text) to authenticated;

-- Clock-out keeps meal confirmation and can store GPS accuracy and status.
drop function if exists public.clock_out_shift(text, timestamptz, timestamptz, boolean, text, double precision, double precision);
create or replace function public.clock_out_shift(p_meal_status text,
  p_meal_start timestamptz default null, p_meal_end timestamptz default null,
  p_rest_ok boolean default true, p_note text default null,
  p_out_lat double precision default null, p_out_lng double precision default null,
  p_out_accuracy_m numeric default null, p_out_gps_status text default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; extra int;
begin
  select * into e from public.time_entries where user_id = auth.uid() and clock_out is null and voided_at is null for update;
  if not found then raise exception 'You are not clocked in'; end if;
  extra := case when e.break_started is not null
    then greatest(0, round(extract(epoch from (now() - e.break_started)) / 60.0)::int) else 0 end;
  perform set_config('crew.trusted_punch', 'on', true);
  update public.time_entries set
    clock_out = now(),
    break_started = null,
    break_minutes = break_minutes + extra,
    note = coalesce(nullif(left(p_note, 1000), ''), note),
    out_lat = coalesce(p_out_lat, out_lat),
    out_lng = coalesce(p_out_lng, out_lng),
    out_accuracy_m = coalesce(p_out_accuracy_m, out_accuracy_m),
    out_gps_status = coalesce(nullif(p_out_gps_status, ''), out_gps_status,
      case when coalesce(p_out_lat, out_lat) is not null then 'captured' else 'unavailable' end)
  where id = e.id;
  perform set_config('crew.trusted_punch', 'off', true);
  return public.confirm_meal(e.id, p_meal_status, p_meal_start, p_meal_end, p_rest_ok, p_note);
end $$;

revoke all on function public.clock_out_shift(text, timestamptz, timestamptz, boolean, text, double precision, double precision, numeric, text) from public, anon;
grant execute on function public.clock_out_shift(text, timestamptz, timestamptz, boolean, text, double precision, double precision, numeric, text) to authenticated;

-- GPS on a stored punch cannot be rewritten after the event is recorded.
create or replace function public.guard_time_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('crew.trusted_punch', true) = 'on' then
    if tg_op = 'UPDATE' then
      if new.in_lat is distinct from old.in_lat or new.in_lng is distinct from old.in_lng
         or new.in_accuracy_m is distinct from old.in_accuracy_m then
        raise exception 'Check-in GPS is not edited in place';
      end if;
      if old.clock_out is not null and (
           new.out_lat is distinct from old.out_lat or new.out_lng is distinct from old.out_lng
           or new.out_accuracy_m is distinct from old.out_accuracy_m) then
        raise exception 'Check-out GPS is not edited in place';
      end if;
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.voided_at is not null then
    raise exception 'This punch was replaced by a correction and cannot change';
  end if;
  if public.is_confidential_officer() then
    if tg_op = 'UPDATE' and (
         new.voided_at is distinct from old.voided_at or new.voided_by is distinct from old.voided_by
         or new.replaces_entry_id is distinct from old.replaces_entry_id or new.user_id is distinct from old.user_id) then
      raise exception 'Punches are voided and replaced only through a correction' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and old.clock_out is not null and (
         new.clock_in is distinct from old.clock_in or new.clock_out is distinct from old.clock_out
         or new.break_minutes is distinct from old.break_minutes or new.job_id is distinct from old.job_id) then
      raise exception 'A finished punch is not edited in place. Use Correct punch: it voids this punch and adds a replacement.'
        using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and (
         new.in_lat is distinct from old.in_lat or new.in_lng is distinct from old.in_lng
         or new.in_accuracy_m is distinct from old.in_accuracy_m
         or (old.clock_out is not null and (
              new.out_lat is distinct from old.out_lat or new.out_lng is distinct from old.out_lng
              or new.out_accuracy_m is distinct from old.out_accuracy_m))) then
      raise exception 'Attendance GPS is not edited in place. The original record stays.' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.clock_in := now(); new.clock_out := null; new.break_minutes := 0; new.break_started := null;
  else
    new.clock_in := old.clock_in;
    if new.clock_out is not null and old.clock_out is null then new.clock_out := now(); end if;
    if new.break_started is not null and old.break_started is null then new.break_started := now(); end if;
    new.voided_at := old.voided_at; new.voided_by := old.voided_by; new.void_reason := old.void_reason;
    new.replaces_entry_id := old.replaces_entry_id; new.source := old.source;
    new.meal_status := old.meal_status; new.meal_start := old.meal_start; new.meal_end := old.meal_end;
    new.meal_minutes := old.meal_minutes; new.meal_premium := old.meal_premium; new.meal_premium_reason := old.meal_premium_reason;
    new.in_lat := old.in_lat; new.in_lng := old.in_lng; new.in_accuracy_m := old.in_accuracy_m; new.in_gps_status := old.in_gps_status;
    if old.clock_out is not null then
      new.out_lat := old.out_lat; new.out_lng := old.out_lng; new.out_accuracy_m := old.out_accuracy_m; new.out_gps_status := old.out_gps_status;
    end if;
  end if;
  return new;
end $$;
