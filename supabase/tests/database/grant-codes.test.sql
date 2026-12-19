begin;
select plan(16);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.admin', gen_random_uuid()::text, true);
select set_config('t.batch', 'Testers ' || gen_random_uuid(), true);

-- Made in batches

select tests.act_as(current_setting('t.ada')::uuid);
select throws_ok(
  $$ select * from public.admin_make_codes(current_setting('t.admin')::uuid, 'Mine', null, 'supporter', null, null, 1, 1) $$,
  '42501', null,
  'no account makes codes as an admin does'
);
select tests.act_as_postgres();
create temp table made on commit drop as
  select * from public.admin_make_codes(current_setting('t.admin')::uuid, current_setting('t.batch'), 'beta', 'supporter', 30, null, 3, 1) as code;
select is((select count(*)::integer from made), 3, 'an admin makes a batch of codes');
select ok(
  (select bool_and(code ~ '^BETA-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$') from made),
  'each its prefix and a random part of twelve, in groups, of no letters read for one another'
);
select set_config('t.code', (select code from made order by code limit 1), true);
select set_config('t.other', (select code from made order by code offset 1 limit 1), true);
select tests.act_as_service_role();
select throws_ok(
  $$ select * from public.admin_make_codes(current_setting('t.admin')::uuid, 'Too many', null, 'supporter', 30, null, 1001, 1) $$,
  '23514', null,
  'a thousand at most at once'
);
select is(
  (select (b ->> 'made')::integer from jsonb_array_elements(public.admin_batches(100, 0) -> 'items') b where b ->> 'batch' = current_setting('t.batch')),
  3,
  'the batches are listed, each with how many it made'
);

-- Redeemed once

select tests.act_as_anon();
select throws_ok(
  $$ select public.redeem_code(current_setting('t.code')) $$,
  '42501', null,
  'no one redeems a code without signing in'
);
select tests.act_as(current_setting('t.ada')::uuid);
select is(
  public.redeem_code(lower(replace(current_setting('t.code'), '-', ' '))) ->> 'tier',
  'supporter',
  'someone signed in redeems a code, typed in any case and without its dashes'
);
select is(
  (select source || ' ' || tier from public.entitlements where user_id = current_setting('t.ada')::uuid),
  'promo supporter',
  'which writes the tier as their own row'
);
select ok(
  (select ends_at between now() + interval '30 days' - interval '1 minute' and now() + interval '30 days'
   from public.entitlements where user_id = current_setting('t.ada')::uuid),
  'for the code''s days from now'
);
select tests.act_as(current_setting('t.bo')::uuid);
select throws_ok(
  $$ select public.redeem_code(current_setting('t.code')) $$,
  'P0002', null,
  'a code redeems once'
);
select throws_ok(
  $$ select public.redeem_code('BETA-AAAA-BBBB-CCCC') $$,
  'P0002', null,
  'and a code never made redeems nothing'
);
select tests.act_as_service_role();
update public.promo_codes set expires_at = now() - interval '1 second' where code = current_setting('t.other');
select tests.act_as(current_setting('t.bo')::uuid);
select throws_ok(
  $$ select public.redeem_code(current_setting('t.other')) $$,
  'P0002', null,
  'nor one past its expiry'
);
select tests.act_as_service_role();
select is(
  (select (b ->> 'redeemed')::integer from jsonb_array_elements(public.admin_batches(100, 0) -> 'items') b where b ->> 'batch' = current_setting('t.batch')),
  1,
  'its batch counts it redeemed'
);

-- When its month ends (M6b's exit)

select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(gen_random_uuid(), 'World ' || n) from generate_series(1, 5) n;
select tests.act_as_postgres();
update public.entitlements set ends_at = now() - interval '1 second' where user_id = current_setting('t.ada')::uuid;
select tests.act_as(current_setting('t.ada')::uuid);
select is(
  (select count(*)::integer from public.my_worlds() where role = 'owner'),
  5,
  'once its month ends, every world made under it is still the account''s'
);
select lives_ok(
  $$ update public.worlds set name = 'Renamed' where id in (select id from public.my_worlds() where role = 'owner') $$,
  'and editable'
);
select is(
  tests.hint_of($$ select public.create_world(gen_random_uuid(), 'One more') $$),
  'maxWorlds',
  'while a new one past the free limit is refused'
);

select * from finish();
rollback;
