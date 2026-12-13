-- 0009: Telephone & Communications dashboard storage.
-- PROPOSED. Not applied. Only the Owner applies migrations (Supabase: SQL Editor > New query > paste > Run).
-- Safe to run once; touches no existing table. Depends on public.is_admin() from 0001.
--
-- The phone-system box writes /rosenex-os/telephone/comms/dashboard-data.json (schema_version 1).
-- That whole export is stored here as ONE row (always the latest). The admin page /office/communications reads it.
-- History stays on the box (communications.csv, callbacks.csv, processing-ledger.csv + daily Drive backups).

create table public.comms_snapshot (
  id boolean primary key default true check (id),           -- single-row table
  schema_version int not null,
  generated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) < 5000000),
  imported_at timestamptz not null default now(),
  imported_by uuid default auth.uid()
);
alter table public.comms_snapshot enable row level security;
-- Admins read. There are NO insert/update/delete policies: the only way in is comms_import() below.
create policy "admin read" on public.comms_snapshot for select using (public.is_admin());
revoke all on public.comms_snapshot from anon;
revoke insert, update, delete on public.comms_snapshot from authenticated;
grant select on public.comms_snapshot to authenticated;

-- Optional least-privilege sync account: a normal (customer-role) user listed here may call comms_import()
-- and nothing else. It cannot read the snapshot or any other table.
create table public.comms_writers (
  user_id uuid primary key references auth.users on delete cascade,
  note text,
  created_at timestamptz not null default now()
);
alter table public.comms_writers enable row level security;
create policy "admin all" on public.comms_writers for all using (public.is_admin()) with check (public.is_admin());
revoke all on public.comms_writers from anon;
grant select, insert, update, delete on public.comms_writers to authenticated;

create or replace function public.comms_import(p jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare gen timestamptz;
begin
  if auth.uid() is null
     or not (public.is_admin() or exists (select 1 from public.comms_writers w where w.user_id = auth.uid())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or (p ->> 'schema_version') is distinct from '1'
     or jsonb_typeof(p -> 'communications') is distinct from 'array'
     or jsonb_typeof(p -> 'callbacks') is distinct from 'array'
     or jsonb_typeof(p -> 'caller_history') is distinct from 'array' then
    raise exception 'Not a schema_version 1 dashboard export' using errcode = '22023';
  end if;
  gen := (p ->> 'generated_at')::timestamptz;
  if gen is null then raise exception 'generated_at is required' using errcode = '22023'; end if;
  -- Never let an older export overwrite a newer one.
  insert into public.comms_snapshot (id, schema_version, generated_at, payload)
  values (true, 1, gen, p)
  on conflict (id) do update
    set schema_version = 1, generated_at = excluded.generated_at, payload = excluded.payload,
        imported_at = now(), imported_by = auth.uid()
    where public.comms_snapshot.generated_at <= excluded.generated_at;
  return (select generated_at from public.comms_snapshot where id);
end $$;
revoke all on function public.comms_import(jsonb) from public, anon;
grant execute on function public.comms_import(jsonb) to authenticated;
