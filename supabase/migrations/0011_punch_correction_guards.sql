-- =====================================================================
-- 0011: Punches are never edited in place, and empty payroll batches
-- cannot be approved. Safe on top of 0001-0010. Re-runnable.
-- =====================================================================
-- Found in staging testing (2026-12-12):
--   * guard_time_entry() let administrators rewrite clock_in / clock_out of
--     a finished punch in place (office "Crew time" Save). The rule is that a
--     punch is never edited or deleted: a correction voids the original and
--     adds a replacement. Administrators now correct through
--     admin_correct_punch(), which does exactly that and records the decision
--     in time_corrections. Voided punches cannot change for anyone.
--   * A payroll batch with no files could be finance-approved and published.

create or replace function public.guard_time_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- The trusted punch functions (offline sync, clock-out, corrections) set this.
  if current_setting('crew.trusted_punch', true) = 'on' then return new; end if;
  if tg_op = 'UPDATE' and old.voided_at is not null then
    raise exception 'This punch was replaced by a correction and cannot change';
  end if;
  if public.is_admin() then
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
  end if;
  return new;
end $$;

-- Office correction of a punch: void the original, add the replacement, keep the reason.
create or replace function public.admin_correct_punch(
  p_entry uuid, p_clock_in timestamptz, p_clock_out timestamptz, p_break_minutes integer, p_reason text)
returns public.time_entries
language plpgsql security definer set search_path = public as $$
declare o public.time_entries; n public.time_entries; c uuid;
begin
  if not public.is_admin() then raise exception 'Only an administrator can correct a punch' using errcode = '42501'; end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'Say why the punch is being corrected'; end if;
  if p_clock_in is null or p_clock_out is null then raise exception 'Enter both clock-in and clock-out'; end if;
  if p_clock_out <= p_clock_in then raise exception 'Clock-out must be after clock-in'; end if;
  if p_clock_out - p_clock_in > interval '24 hours' then raise exception 'A punch cannot be longer than 24 hours'; end if;
  if coalesce(p_break_minutes, 0) < 0 or coalesce(p_break_minutes, 0) * interval '1 minute' >= (p_clock_out - p_clock_in) then
    raise exception 'Break minutes must be zero or more and shorter than the shift';
  end if;
  select * into o from public.time_entries where id = p_entry for update;
  if not found then raise exception 'Punch not found'; end if;
  if o.voided_at is not null then raise exception 'This punch was already replaced by a correction'; end if;
  if o.user_id = auth.uid() then raise exception 'You cannot correct your own punch'; end if;
  perform set_config('crew.trusted_punch', 'on', true);
  insert into public.time_entries (user_id, job_id, job_name, clock_in, clock_out, break_minutes, source, replaces_entry_id, note)
  values (o.user_id, o.job_id, o.job_name, p_clock_in, p_clock_out, coalesce(p_break_minutes, 0), 'Correction', o.id,
          'Office correction: ' || left(trim(p_reason), 300))
  returning * into n;
  update public.time_entries set voided_at = now(), voided_by = auth.uid(),
         void_reason = 'Corrected by office: ' || left(trim(p_reason), 300)
   where id = o.id;
  perform set_config('crew.trusted_punch', 'off', true);
  insert into public.time_corrections (user_id, time_entry_id, kind, requested_clock_in, requested_clock_out, reason,
                                       status, reviewed_by, reviewed_at, review_note, result_entry_id)
  values (o.user_id, o.id, 'Wrong time', p_clock_in, p_clock_out, left(trim(p_reason), 2000),
          'Approved', auth.uid(), now(), 'Corrected by office', n.id)
  returning id into c;
  perform public.notify_user(o.user_id, 'time', 'Your punch was corrected', left(trim(p_reason), 300), '/crew');
  return n;
end $$;
revoke all on function public.admin_correct_punch(uuid, timestamptz, timestamptz, integer, text) from public, anon;
grant execute on function public.admin_correct_punch(uuid, timestamptz, timestamptz, integer, text) to authenticated;

-- A batch needs at least one file before finance can approve it.
create or replace function public.finance_approve_batch(p_batch uuid) returns public.payroll_import_batches
language plpgsql security definer set search_path = public as $$
declare b public.payroll_import_batches; bad integer;
begin
  if not (public.has_role(array['finance','executive','admin']) and public.is_aal2()) then raise exception 'Two-factor finance sign-in required'; end if;
  select * into b from public.payroll_import_batches where id = p_batch for update;
  if not found then raise exception 'Batch not found'; end if;
  if b.status <> 'Review' then raise exception 'Batch is not in review'; end if;
  if not exists (select 1 from public.payroll_documents where batch_id = p_batch and status = 'Pending') then
    raise exception 'This batch has no files. Add the QuickBooks PDF first.';
  end if;
  select count(*) into bad from public.payroll_documents where batch_id = p_batch and status = 'Pending' and match_status in ('Unmatched','Duplicate');
  if bad > 0 then raise exception '% document(s) still unmatched or duplicate', bad; end if;
  update public.payroll_import_batches set status = 'Finance approved', finance_reviewed_by = auth.uid(), finance_reviewed_at = now()
   where id = p_batch returning * into b;
  return b;
end $$;
