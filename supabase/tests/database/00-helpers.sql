-- Helpers every database test uses, kept in a schema of their own in the local database only.
-- Tests make their own accounts and worlds with fresh ids and look only at those, so they pass on
-- a database full of other tests' data (docs/development.md).
begin;
create extension if not exists pgtap with schema extensions;
create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;

create or replace function tests.create_user(p_name text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data)
  values (
    uid, uid || '@test.invalid', 'authenticated', 'authenticated',
    case when p_name is null then '{}'::jsonb else jsonb_build_object('full_name', p_name) end
  );
  return uid;
end;
$$;

-- An account's email, for its session's claims; readable whichever role is acting.
create or replace function tests.email_of(p_user uuid)
returns text
language sql stable security definer set search_path = ''
as $$ select email from auth.users where id = p_user $$;

create or replace function tests.act_as(p_user uuid)
returns void
language plpgsql set search_path = ''
as $$
begin
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', p_user, 'role', 'authenticated', 'email', tests.email_of(p_user))::text,
    true
  );
  perform set_config('role', 'authenticated', true);
end;
$$;

-- Acts as an account at a given assurance level: 'aal1' after one factor, 'aal2' after two.
create or replace function tests.act_as_at(p_user uuid, p_aal text)
returns void
language plpgsql set search_path = ''
as $$
begin
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', p_user, 'role', 'authenticated', 'email', tests.email_of(p_user), 'aal', p_aal)::text,
    true
  );
  perform set_config('role', 'authenticated', true);
end;
$$;

-- Gives an account a verified authenticator app, as turning on two-factor does.
create or replace function tests.add_second_factor(p_user uuid)
returns void
language sql security definer set search_path = ''
as $$
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
  values (gen_random_uuid(), p_user, 'app-' || gen_random_uuid(), 'totp', 'verified', now(), now(), 'secret');
$$;

create or replace function tests.act_as_anon()
returns void
language plpgsql set search_path = ''
as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end;
$$;

create or replace function tests.act_as_postgres()
returns void
language plpgsql set search_path = ''
as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end;
$$;

-- Acts as the server's service role, as the admin area's server code does.
create or replace function tests.act_as_service_role()
returns void
language plpgsql set search_path = ''
as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end;
$$;

-- The hint of the error a statement raises, run as whoever is acting: a refusal at a limit names
-- the limit there.
create or replace function tests.hint_of(p_sql text)
returns text
language plpgsql set search_path = ''
as $$
declare
  hint text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics hint = pg_exception_hint;
  return hint;
end;
$$;

-- An account as if it signed up this many days ago, old enough to list and to vote (PLAN D130).
create or replace function tests.age_account(p_user uuid, p_days integer default 7)
returns void
language sql security definer set search_path = ''
as $$ update public.profiles set created_at = now() - make_interval(days => p_days) where id = p_user $$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

select plan(1);
select has_function('tests', 'act_as', array['uuid'], 'test helpers are installed');
select * from finish();
commit;
