-- Test-only identity shim for an empty disposable PostgreSQL cluster.
-- Never use this shim to authenticate users.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('demo.subject',true),'')::uuid
$$;
grant usage on schema auth to authenticated;
