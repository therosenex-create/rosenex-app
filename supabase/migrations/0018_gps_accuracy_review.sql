-- =====================================================================
-- 0018: GPS accuracy is required before a punch can be verified.
-- =====================================================================
-- Additive and re-runnable. Apply on staging only after review.
-- Does not invent coordinates, edit punches, or calculate pay.
-- A missing accuracy, a poor accuracy radius, unavailable GPS, or
-- denied permission is unreliable and is not marked verified.
-- Existing attendance events stay immutable.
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
  if p_accuracy is null or p_accuracy <= 0 or p_accuracy > 150
     or (p_radius is not null and p_radius > 0 and p_accuracy > p_radius) then
    return query select false, true, 'location_discrepancy', null::numeric,
      case when p_accuracy is null then 'Accuracy not recorded. Administrator review required'
           else 'Location accuracy is unreliable and needs administrator review' end;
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
  return query select true, false, null::text, round(dist::numeric, 1), 'Inside the approved jobsite boundary';
end $$;
