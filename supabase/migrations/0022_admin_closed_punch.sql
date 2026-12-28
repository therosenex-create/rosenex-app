-- =====================================================================
-- 0022: An administrator close keeps the original punch source and
-- records that an administrator closed it.
-- =====================================================================
-- Additive and re-runnable. Apply on staging only after review.
-- Does not edit or delete existing punches or attendance events.
-- Does not change source labels. Does not invent coordinates.
-- =====================================================================

alter table public.time_entries
  add column if not exists admin_closed_by uuid,
  add column if not exists admin_closed_at timestamptz;

create or replace view public.time_entries_effective with (security_invoker = true) as
  select t.* from public.time_entries t
  where t.voided_at is null
    and not exists (
      select 1 from public.time_entry_exclusions x
      where x.entry_id = t.id and x.restored_at is null
    );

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
      new.admin_closed_by := old.admin_closed_by;
      new.admin_closed_at := old.admin_closed_at;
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
    if tg_op = 'UPDATE' then
      new.admin_closed_by := old.admin_closed_by;
      new.admin_closed_at := old.admin_closed_at;
      if old.clock_out is null and new.clock_out is not null
         and new.user_id is distinct from auth.uid() then
        new.admin_closed_by := auth.uid();
        new.admin_closed_at := now();
      end if;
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
    new.admin_closed_by := null; new.admin_closed_at := null;
  else
    new.clock_in := old.clock_in;
    if new.clock_out is not null and old.clock_out is null then new.clock_out := now(); end if;
    if new.break_started is not null and old.break_started is null then new.break_started := now(); end if;
    new.voided_at := old.voided_at; new.voided_by := old.voided_by; new.void_reason := old.void_reason;
    new.replaces_entry_id := old.replaces_entry_id; new.source := old.source;
    new.meal_status := old.meal_status; new.meal_start := old.meal_start; new.meal_end := old.meal_end;
    new.meal_minutes := old.meal_minutes; new.meal_premium := old.meal_premium; new.meal_premium_reason := old.meal_premium_reason;
    new.in_lat := old.in_lat; new.in_lng := old.in_lng; new.in_accuracy_m := old.in_accuracy_m; new.in_gps_status := old.in_gps_status;
    new.admin_closed_by := old.admin_closed_by; new.admin_closed_at := old.admin_closed_at;
    if old.clock_out is not null then
      new.out_lat := old.out_lat; new.out_lng := old.out_lng; new.out_accuracy_m := old.out_accuracy_m; new.out_gps_status := old.out_gps_status;
    end if;
  end if;
  return new;
end $$;
