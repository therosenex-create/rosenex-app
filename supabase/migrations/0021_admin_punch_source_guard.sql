-- =====================================================================
-- 0021: Administrator punches stay unverified, and offline close keeps
-- the offline reason.
-- =====================================================================
-- Additive and re-runnable. Apply on staging only after review.
-- Does not edit or delete existing attendance events or punches.
-- Does not invent coordinates. The attendance writer stays closed to
-- anonymous and signed-in clients.
-- =====================================================================

create or replace function public.record_attendance_event(
  p_entry public.time_entries, p_kind text, p_at timestamptz,
  p_lat double precision, p_lng double precision, p_accuracy numeric, p_gps_status text)
returns void
language plpgsql security definer set search_path = public as $$
declare stored public.time_entries; j public.jobs; v record; detail text; verified boolean; needs boolean; code text; admin_entered boolean;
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
  admin_entered := stored.source in ('Admin', 'Correction', 'Office')
    or (
      auth.uid() is not null
      and stored.user_id is distinct from auth.uid()
      and public.is_confidential_officer()
    );
  if admin_entered then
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

-- A confidential officer inserting a punch for another employee is an
-- administrator punch, even if the client labels the source App or omits it.
-- Correction replacements keep source Correction. Trusted employee punches
-- are unchanged.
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
    if tg_op = 'INSERT' and new.user_id is distinct from auth.uid()
       and coalesce(new.source, '') is distinct from 'Correction' then
      new.source := 'Admin';
    end if;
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
         source = case when source in ('App', 'Web') then 'Offline' else source end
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

grant execute on function public.close_shift_offline(uuid, timestamptz, double precision, double precision, text, timestamptz, timestamptz, text, numeric, text) to authenticated;
