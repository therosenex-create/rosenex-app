-- =====================================================================
-- 0020: Administrator and offline locations are not GPS-verified.
-- =====================================================================
-- Additive and re-runnable. Apply on staging only after review.
-- Does not edit or delete existing attendance events or punches.
-- Does not invent coordinates. Offline sync can store the accuracy the
-- phone already captured. Administrator-entered locations stay flagged.
-- =====================================================================

create or replace function public.record_attendance_event(
  p_entry public.time_entries, p_kind text, p_at timestamptz,
  p_lat double precision, p_lng double precision, p_accuracy numeric, p_gps_status text)
returns void
language plpgsql security definer set search_path = public as $$
declare stored public.time_entries; j public.jobs; v record; detail text; verified boolean; needs boolean; code text;
begin
  if pg_trigger_depth() < 1 then
    raise exception 'Attendance events are written only by the trusted punch path' using errcode = '42501';
  end if;
  if p_kind not in ('check_in', 'check_out') then
    raise exception 'Attendance events are written only by the trusted punch path' using errcode = '42501';
  end if;
  select * into stored from public.time_entries where id = p_entry.id;
  if not found then
    raise exception 'Attendance events are written only by the trusted punch path' using errcode = '42501';
  end if;
  if stored.job_id is not null then
    select * into j from public.jobs where id = stored.job_id;
  end if;
  select * into v from public.classify_punch_location(
    p_lat, p_lng, p_accuracy, p_gps_status,
    j.geofence_lat, j.geofence_lng, j.geofence_radius_m, p_kind);
  verified := coalesce(v.verified, false);
  needs := coalesce(v.needs_review, true);
  code := v.exception_code;
  detail := v.detail;
  if stored.source in ('Office', 'Correction') then
    verified := false;
    needs := true;
    code := coalesce(code, 'location_discrepancy');
    detail := case
      when p_lat is not null then 'Location entered by an administrator. Not independently GPS-verified.'
      else 'Punch entered by an administrator. Not independently GPS-verified.'
    end;
  elsif stored.source = 'Offline' then
    verified := false;
    needs := true;
    detail := 'Offline punch. ' || coalesce(detail, 'Administrator review required')
      || case when p_accuracy is not null then ' Accuracy ' || round(p_accuracy)::text || ' m was kept from the phone.' else '' end;
  end if;
  begin
    insert into public.attendance_events (
      entry_id, user_id, job_id, job_name, event_kind, occurred_at,
      lat, lng, accuracy_m, gps_status,
      geofence_lat, geofence_lng, geofence_radius_m, geofence_label,
      distance_m, verified, needs_review, exception_code, detail)
    values (
      stored.id, stored.user_id, stored.job_id, stored.job_name, p_kind, coalesce(p_at, now()),
      p_lat, p_lng, p_accuracy, coalesce(p_gps_status, case when p_lat is not null then 'captured' else 'unavailable' end),
      j.geofence_lat, j.geofence_lng, j.geofence_radius_m, j.geofence_label,
      v.distance_m, verified, needs, code, detail);
  exception when unique_violation then
    insert into public.attendance_events (
      entry_id, user_id, job_id, job_name, event_kind, occurred_at,
      lat, lng, accuracy_m, gps_status, verified, needs_review, exception_code, detail)
    values (
      stored.id, stored.user_id, stored.job_id, stored.job_name, 'duplicate_event', coalesce(p_at, now()),
      p_lat, p_lng, p_accuracy, p_gps_status, false, true, 'duplicate_event',
      'Duplicate ' || p_kind || ' event. The original attendance record was kept.');
  end;
end $$;

revoke all on function public.record_attendance_event(public.time_entries, text, timestamptz, double precision, double precision, numeric, text) from public, anon, authenticated;

drop function if exists public.record_offline_shift(uuid, uuid, timestamptz, timestamptz, double precision, double precision, double precision, double precision, text, text, timestamptz, timestamptz, text);
create or replace function public.record_offline_shift(
  p_client_id uuid, p_job_id uuid, p_clock_in timestamptz, p_clock_out timestamptz,
  p_in_lat double precision default null, p_in_lng double precision default null,
  p_out_lat double precision default null, p_out_lng double precision default null,
  p_job_name text default null, p_meal_status text default null,
  p_meal_start timestamptz default null, p_meal_end timestamptz default null,
  p_note text default null,
  p_in_accuracy_m numeric default null, p_out_accuracy_m numeric default null,
  p_in_gps_status text default null, p_out_gps_status text default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare e public.time_entries; existing boolean;
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  if p_client_id is null or p_clock_in is null then raise exception 'A punch needs an id and a clock-in time'; end if;
  select * into e from public.time_entries where user_id = auth.uid() and client_id = p_client_id;
  existing := found;
  if existing and (e.clock_out is not null or p_clock_out is null) then return e; end if;
  if p_clock_in > now() + interval '2 minutes' or (p_clock_out is not null and p_clock_out > now() + interval '2 minutes') then
    raise exception 'Punch time is in the future';
  end if;
  if p_clock_in < now() - interval '72 hours' then
    raise exception 'Offline punches older than 72 hours must be entered as a correction request';
  end if;
  if p_clock_out is not null and p_clock_out <= p_clock_in then raise exception 'Clock-out must be after clock-in'; end if;
  perform set_config('crew.trusted_punch', 'on', true);
  if existing then
    update public.time_entries set clock_out = p_clock_out, device_clock_out = p_clock_out,
           out_lat = coalesce(p_out_lat, out_lat), out_lng = coalesce(p_out_lng, out_lng),
           out_accuracy_m = coalesce(p_out_accuracy_m, out_accuracy_m),
           out_gps_status = coalesce(nullif(p_out_gps_status, ''), out_gps_status)
     where id = e.id returning * into e;
  else
    insert into public.time_entries (user_id, job_id, job_name, clock_in, clock_out, client_id, source,
                                     device_clock_in, device_clock_out, in_lat, in_lng, out_lat, out_lng,
                                     in_accuracy_m, out_accuracy_m, in_gps_status, out_gps_status)
    values (auth.uid(), p_job_id, nullif(left(p_job_name, 200), ''), p_clock_in, p_clock_out, p_client_id, 'Offline',
            p_clock_in, p_clock_out, p_in_lat, p_in_lng, p_out_lat, p_out_lng,
            p_in_accuracy_m, p_out_accuracy_m, p_in_gps_status, p_out_gps_status)
    returning * into e;
  end if;
  perform set_config('crew.trusted_punch', 'off', true);
  if p_meal_status is not null and e.clock_out is not null and e.meal_status = 'Unconfirmed' and e.voided_at is null then
    begin
      e := public.confirm_meal(e.id, p_meal_status, p_meal_start, p_meal_end, true, p_note);
    exception when others then
      raise notice 'offline meal not saved: %', sqlerrm;
    end;
  end if;
  return e;
end $$;

drop function if exists public.close_shift_offline(uuid, timestamptz, double precision, double precision, text, timestamptz, timestamptz, text);
create or replace function public.close_shift_offline(
  p_entry uuid, p_clock_out timestamptz,
  p_out_lat double precision default null, p_out_lng double precision default null,
  p_meal_status text default null, p_meal_start timestamptz default null,
  p_meal_end timestamptz default null, p_note text default null,
  p_out_accuracy_m numeric default null, p_out_gps_status text default null)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare e public.time_entries;
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  select * into e from public.time_entries where id = p_entry and user_id = auth.uid() for update;
  if not found then raise exception 'Punch not found'; end if;
  if e.voided_at is not null then raise exception 'This punch was replaced by a correction and cannot change'; end if;
  if e.clock_out is not null then return e; end if;
  if p_clock_out is null or p_clock_out > now() + interval '2 minutes' then raise exception 'Punch time is in the future'; end if;
  if p_clock_out <= e.clock_in then raise exception 'Clock-out must be after clock-in'; end if;
  if e.clock_in < now() - interval '72 hours' then
    raise exception 'Offline punches older than 72 hours must be entered as a correction request';
  end if;
  perform set_config('crew.trusted_punch', 'on', true);
  update public.time_entries set clock_out = p_clock_out, device_clock_out = p_clock_out,
         out_lat = p_out_lat, out_lng = p_out_lng,
         out_accuracy_m = coalesce(p_out_accuracy_m, out_accuracy_m),
         out_gps_status = coalesce(nullif(p_out_gps_status, ''), out_gps_status),
         source = case when source = 'App' then 'Offline' else source end
   where id = e.id returning * into e;
  perform set_config('crew.trusted_punch', 'off', true);
  if p_meal_status is not null and e.meal_status = 'Unconfirmed' then
    begin
      e := public.confirm_meal(e.id, p_meal_status, p_meal_start, p_meal_end, true, p_note);
    exception when others then
      null;
    end;
  end if;
  return e;
end $$;

grant execute on function public.record_offline_shift(uuid, uuid, timestamptz, timestamptz, double precision, double precision, double precision, double precision, text, text, timestamptz, timestamptz, text, numeric, numeric, text, text) to authenticated;
grant execute on function public.close_shift_offline(uuid, timestamptz, double precision, double precision, text, timestamptz, timestamptz, text, numeric, text) to authenticated;
