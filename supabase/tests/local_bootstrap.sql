-- Local stand-in for the Supabase roles, auth schema, and storage schema.
-- Not a migration. Production already has these. Used only by run_local.sh.

do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;

create schema if not exists auth;
create schema if not exists storage;

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(
    case when coalesce(current_setting('request.jwt.claims', true), '') = '' then null
         else current_setting('request.jwt.claims', true)::json->>'sub' end, '')::uuid
$$;

create or replace function auth.jwt() returns jsonb
language sql stable as $$
  select case when coalesce(current_setting('request.jwt.claims', true), '') = '' then '{}'::jsonb
              else current_setting('request.jwt.claims', true)::jsonb end
$$;

create table auth.users (
  instance_id uuid,
  id uuid primary key default gen_random_uuid(),
  aud text,
  role text,
  email text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_app_meta_data jsonb default '{}'::jsonb,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

grant usage on schema auth to anon, authenticated;
grant select on auth.users to authenticated;

create or replace function storage.foldername(name text) returns text[]
language sql immutable as $$ select string_to_array(name, '/') $$;

create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets (id),
  name text not null,
  owner uuid,
  created_at timestamptz not null default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;
grant usage on schema storage to anon, authenticated;
grant select on storage.buckets to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
grant execute on function storage.foldername(text) to anon, authenticated;
