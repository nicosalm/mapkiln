begin;
select plan(8);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.admin', gen_random_uuid()::text, true);
select set_config('t.holt', gen_random_uuid()::text, true);
select set_config('t.wick', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');
select public.create_world(current_setting('t.wick')::uuid, 'Wick');

select throws_ok(
  $$ select public.admin_view_token(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid) $$,
  '42501', null,
  'an account cannot take a token to read a world'
);

select tests.act_as_service_role();
select set_config('t.token', public.admin_view_token(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid), true);

select tests.act_as_anon();
select throws_ok($$ select * from public.admin_view_tokens $$, '42501', null, 'and no one reads the tokens');
select results_eq(
  $$ select id from public.public_world(current_setting('t.token')) $$,
  $$ values (current_setting('t.holt')::uuid) $$,
  'an admin''s token opens its world to view, private as it is, and no other'
);

select tests.act_as_postgres();
update public.admin_view_tokens set expires_at = now() - interval '1 second' where token = current_setting('t.token');
select tests.act_as_anon();
select is_empty(
  $$ select id from public.public_world(current_setting('t.token')) $$,
  'once it has run out, it opens nothing'
);

select tests.act_as_service_role();
select set_config('t.fresh', public.admin_view_token(current_setting('t.wick')::uuid, current_setting('t.admin')::uuid), true);
select tests.act_as_postgres();
select ok(
  not exists (select 1 from public.admin_view_tokens where token = current_setting('t.token')),
  'a token taken clears those run out'
);
select ok(
  (select expires_at from public.admin_view_tokens where token = current_setting('t.fresh'))
    between now() + interval '14 minutes' and now() + interval '16 minutes',
  'and lasts a quarter of an hour'
);

-- A public link opens its world as it did.

update public.worlds set visibility = 'link', public_token = 'a-public-link-token-for-holt'
where id = current_setting('t.holt')::uuid;
select tests.act_as_anon();
select results_eq(
  $$ select id from public.public_world('a-public-link-token-for-holt') $$,
  $$ values (current_setting('t.holt')::uuid) $$,
  'a public link still opens its world'
);
select tests.act_as_postgres();
update public.worlds set visibility = 'private' where id = current_setting('t.holt')::uuid;
select tests.act_as_anon();
select is_empty(
  $$ select id from public.public_world('a-public-link-token-for-holt') $$,
  'and stops when the world goes private'
);

select * from finish();
rollback;
