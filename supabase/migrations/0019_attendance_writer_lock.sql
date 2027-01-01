-- =====================================================================
-- 0019: Attendance events are written only by the trusted punch path.
-- =====================================================================
-- Additive and re-runnable. Apply on staging only after review.
-- Does not edit or delete attendance records, punches, or pay.
-- Clients cannot call the writer, and a direct call cannot supply a
-- verified flag or another employee's punch.
-- =====================================================================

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
  if p_accuracy is null or p_accuracy <= 0 then
    return query select false, true, 'location_discrepancy', null::numeric, 'Accuracy not recorded. Administrator review required';
    return;
  end if;
  if p_accuracy > 150 or (p_radius is not null and p_radius > 0 and p_accuracy > p_radius) then
    return query select false, true, 'location_discrepancy', null::numeric, 'Location accuracy is unreliable and needs administrator review';
    return;
  end if;
  if p_geo_lat is null or p_geo_lng is null or p_radius is null or p_radius <= 0 then
    return query select false, true, 'geofence_not_set', null::numeric, 'Geofence not set';
    return;
  end if;
  dist := public.haversine_m(p_lat, p_lng, p_geo_lat, p_geo_lng);
  if dist > p_radius then
    return query select false, true,
      case when p_event = 'check_out' then 'check_out_outside' else 'check_in_outside' end,
      round(dist::numeric, 1),
      case when p_event = 'check_out' then 'Check-out outside the jobsite' else 'Check-in outside the jobsite' end;
    return;
  end if;
  if dist + p_accuracy > p_radius then
    return query select false, true, 'location_discrepancy', round(dist::numeric, 1),
      'The accuracy radius may fall outside the jobsite. Administrator review required';
    return;
  end if;
  return query select true, false, null::text, round(dist::numeric, 1), 'Inside the approved jobsite boundary';
end $$;

create or replace function public.record_attendance_event(
  p_entry public.time_entries, p_kind text, p_at timestamptz,
  p_lat double precision, p_lng double precision, p_accuracy numeric, p_gps_status text)
returns void
language plpgsql security definer set search_path = public as $$
declare stored public.time_entries; j public.jobs; v record;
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
      v.distance_m, coalesce(v.verified, false), coalesce(v.needs_review, true), v.exception_code, v.detail);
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
revoke all on function public.sync_attendance_events() from public, anon, authenticated;
revoke all on function public.guard_attendance_event() from public, anon, authenticated;
