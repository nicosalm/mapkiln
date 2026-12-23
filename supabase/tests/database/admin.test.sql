begin;
select plan(16);

select set_config('t.ada', tests.create_user('Ada Quillfeather')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.admin', gen_random_uuid()::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Holt');

-- Only the service role asks

select throws_ok(
  $$ select public.admin_accounts('', 10, 0) $$,
  '42501', null,
  'an account cannot search accounts'
);
select throws_ok(
  $$ select public.admin_account(current_setting('t.bo')::uuid) $$,
  '42501', null,
  'nor read one'
);
select tests.act_as_anon();
select throws_ok(
  $$ select public.admin_account(current_setting('t.bo')::uuid) $$,
  '42501', null,
  'and neither can a visitor'
);

-- Finding an account

select tests.act_as_service_role();
select results_eq(
  $$ select (found ->> 'id')::uuid from jsonb_array_elements(public.admin_accounts('quillfeather', 10, 0) -> 'items') found $$,
  $$ values (current_setting('t.ada')::uuid) $$,
  'an account is found by part of its name'
);
select results_eq(
  $$ select (found ->> 'id')::uuid from jsonb_array_elements(public.admin_accounts(split_part(split_part(tests.email_of(current_setting('t.bo')::uuid), '@', 1), '-', 5), 10, 0) -> 'items') found $$,
  $$ values (current_setting('t.bo')::uuid) $$,
  'by part of its email'
);
select results_eq(
  $$ select (found ->> 'id')::uuid from jsonb_array_elements(public.admin_accounts('  ' || upper(current_setting('t.bo')) || ' ', 10, 0) -> 'items') found $$,
  $$ values (current_setting('t.bo')::uuid) $$,
  'or by its id, however it is typed'
);
select is(
  jsonb_array_length(public.admin_accounts('', 1, 0) -> 'items'),
  1,
  'nothing typed lists the newest, as many as asked'
);

-- One account

insert into public.entitlements (user_id, source, tier, reason, granted_by)
values (current_setting('t.ada')::uuid, 'grant', 'supporter', 'a tester', current_setting('t.admin')::uuid);
select is(
  (select public.admin_account(current_setting('t.ada')::uuid) #>> '{worlds,0,name}'),
  'Holt',
  'an account shows the worlds it owns'
);
select is(
  (select public.admin_account(current_setting('t.ada')::uuid) -> 'effective' -> 'maxWorlds'),
  '50'::jsonb,
  'and what it holds, its grants among them'
);
select ok(
  public.admin_account(gen_random_uuid()) is null,
  'an id that names no account shows nothing'
);

-- What the admin area's server code writes

select lives_ok(
  $$ insert into public.admin_audit_log (actor_id, action, target_type, target_id, reason)
     values (current_setting('t.admin')::uuid, 'entitlement.grant', 'account', current_setting('t.bo'), 'a tester') $$,
  'the service role writes the audit log'
);
select lives_ok(
  $$ insert into public.entitlements (user_id, source, tier, reason, granted_by)
     values (current_setting('t.bo')::uuid, 'grant', 'supporter', 'a friend', current_setting('t.admin')::uuid) $$,
  'grants a tier'
);
select ok(
  public.admin_end_grant(current_setting('t.bo')::uuid, (
    select e.id from public.entitlements e
    where e.user_id = current_setting('t.bo')::uuid and e.reason = 'a friend'
  )),
  'and ends a grant by Postgres''s own clock'
);
select is(
  public.admin_account(current_setting('t.bo')::uuid) -> 'effective' -> 'maxWorlds',
  '3'::jsonb,
  'so the account holds what it did at once, whatever the server''s clock says'
);
select ok(
  not public.admin_end_grant(current_setting('t.bo')::uuid, (
    select e.id from public.entitlements e
    where e.user_id = current_setting('t.bo')::uuid and e.reason = 'a friend'
  )),
  'a grant ended already is not ended again'
);
select ok(
  not public.admin_end_grant(current_setting('t.bo')::uuid, (
    select e.id from public.entitlements e where e.user_id = current_setting('t.ada')::uuid limit 1
  )),
  'nor is another account''s'
);

select * from finish();
rollback;
