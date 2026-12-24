-- =====================================================================
-- 0015: A missed-break correction voids the original and adds a
-- replacement with the corrected break minutes. Re-runnable. Staging first.
-- =====================================================================
-- 0007 skipped Missed break on approval, so the punch never changed.
-- Punches are still never edited in place.

alter table public.time_corrections
  add column if not exists requested_break_minutes integer
    check (requested_break_minutes is null or requested_break_minutes >= 0);

create or replace function public.review_time_correction(p_id uuid, p_approve boolean, p_note text default null)
returns public.time_corrections
language plpgsql security definer set search_path = public as $$
declare
  c public.time_corrections;
  o public.time_entries;
  n public.time_entries;
  job uuid;
  job_name text;
  brk integer;
begin
  select * into c from public.time_corrections where id = p_id for update;
  if not found then raise exception 'Correction not found'; end if;
  if c.status <> 'Pending' then raise exception 'Already decided'; end if;
  if not public.can_review_user(c.user_id) or not public.has_role(array['project_manager','executive','admin','finance']) then
    raise exception 'Not allowed';
  end if;
  if c.user_id = auth.uid() then raise exception 'You cannot approve your own correction'; end if;
  if p_approve and c.kind <> 'Missing punch' and c.time_entry_id is null then
    raise exception 'Pick the punch that needs correcting';
  end if;
  if p_approve and c.kind = 'Missed break' and c.requested_break_minutes is null then
    raise exception 'Enter the break minutes that should have been recorded';
  end if;
  if p_approve then
    if c.time_entry_id is not null then
      select * into o from public.time_entries where id = c.time_entry_id for update;
      if not found then raise exception 'Original punch not found'; end if;
      if o.user_id <> c.user_id then raise exception 'That punch does not belong to this employee'; end if;
      if o.voided_at is not null then raise exception 'That punch was already replaced by a correction'; end if;
    end if;
    job := coalesce(c.requested_job_id, o.job_id);
    job_name := o.job_name;
    if job is not null then
      select j.name into job_name from public.jobs j where j.id = job;
    end if;
    brk := case when c.kind = 'Missed break' then c.requested_break_minutes else coalesce(o.break_minutes, 0) end;
    if o.clock_out is not null and brk * interval '1 minute' >= (coalesce(c.requested_clock_out, o.clock_out) - coalesce(c.requested_clock_in, o.clock_in)) then
      raise exception 'Break minutes must be shorter than the shift';
    end if;
    perform set_config('crew.trusted_punch', 'on', true);
    insert into public.time_entries (
      user_id, job_id, job_name, clock_in, clock_out, break_minutes, source, replaces_entry_id, note,
      meal_status, meal_start, meal_end, meal_minutes, meal_premium, meal_premium_reason, rest_breaks_confirmed, meal_note
    )
    values (
      c.user_id, job, job_name,
      coalesce(c.requested_clock_in, o.clock_in), coalesce(c.requested_clock_out, o.clock_out),
      brk, 'Correction', o.id, 'Correction: ' || c.reason,
      coalesce(o.meal_status, 'Unconfirmed'), o.meal_start, o.meal_end, coalesce(o.meal_minutes, 0),
      coalesce(o.meal_premium, false), o.meal_premium_reason, o.rest_breaks_confirmed, o.meal_note
    )
    returning * into n;
    if o.id is not null then
      update public.time_entries set voided_at = now(), voided_by = auth.uid(), void_reason = 'Replaced by correction ' || c.id
        where id = o.id;
    end if;
    perform set_config('crew.trusted_punch', 'off', true);
  end if;
  update public.time_corrections set status = case when p_approve then 'Approved' else 'Rejected' end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note, result_entry_id = n.id
   where id = p_id returning * into c;
  perform public.notify_user(c.user_id, 'time',
    case when p_approve then 'Time correction approved' else 'Time correction declined' end, p_note, '/crew');
  return c;
end $$;

revoke all on function public.review_time_correction(uuid, boolean, text) from public, anon;
grant execute on function public.review_time_correction(uuid, boolean, text) to authenticated;
