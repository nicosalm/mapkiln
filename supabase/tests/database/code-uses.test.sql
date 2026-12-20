begin;
select plan(21);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.cy', tests.create_user('Cy')::text, true);
select set_config('t.ada_row', (
  select jsonb_build_object('accountId', p.id, 'name', p.display_name, 'username', p.username, 'email', u.email)
  from public.profiles p join auth.users u on u.id = p.id
  where p.id = current_setting('t.ada')::uuid
)::text, true);
select set_config('t.admin', gen_random_uuid()::text, true);
select set_config('t.link', 'Site link ' || gen_random_uuid(), true);
select set_config('t.kept', 'Kept ' || gen_random_uuid(), true);
select set_config('t.unused', 'Unused ' || gen_random_uuid(), true);

-- A code for many accounts

select tests.act_as_service_role();
select throws_ok(
  format($$ select * from public.admin_make_codes(%L, 'None', null, 'supporter', null, null, 1, 0) $$, current_setting('t.admin')),
  '23514', null,
  'a code is made for one use at least'
);
select throws_ok(
  format($$ select * from public.admin_make_codes(%L, 'Lots', null, 'supporter', null, null, 1, 100001) $$, current_setting('t.admin')),
  '23514', null,
  'and a hundred thousand at most'
);
select set_config('t.code', (
  select code from public.admin_make_codes(current_setting('t.admin')::uuid, current_setting('t.link'), null, 'supporter', null, null, 1, 2) code
), true);

select tests.act_as(current_setting('t.ada')::uuid);
select is(public.redeem_code(current_setting('t.code')) ->> 'tier', 'supporter', 'one account redeems a code made for two uses');
select throws_ok(
  $$ select public.redeem_code(current_setting('t.code')) $$,
  '23505', null,
  'once'
);
select tests.act_as(current_setting('t.bo')::uuid);
select is(public.redeem_code(current_setting('t.code')) ->> 'tier', 'supporter', 'and another account redeems it too');
select tests.act_as(current_setting('t.cy')::uuid);
select throws_ok(
  $$ select public.redeem_code(current_setting('t.code')) $$,
  'P0002', null,
  'until its uses run out'
);
select tests.act_as_service_role();
select is(
  (select count(*)::integer from public.entitlements
   where source = 'promo' and source_ref = (select id::text from public.promo_codes where code = current_setting('t.code'))),
  2,
  'each redemption written as its account''s entitlement'
);
select is(
  (select b - 'madeAt'::text from jsonb_array_elements(public.admin_batches(100, 0) -> 'items') b
   where b ->> 'batch' = current_setting('t.link')),
  jsonb_build_object(
    'batch', current_setting('t.link'), 'tier', 'supporter', 'days', null, 'expiresAt', null,
    'made', 1, 'usesEach', 2, 'uses', 2, 'redeemed', 2
  ),
  'its batch counts its uses and those redeemed'
);
select is(
  (select row(uses, max_uses, redeemable)::text from public.admin_batch_codes(current_setting('t.link'))),
  '(2,2,f)',
  'and its code is listed as redeemed as often as it was made for'
);

-- Who redeemed a batch's codes

select is(
  (select array_agg(r ->> 'accountId' order by r ->> 'accountId')
   from jsonb_array_elements(public.admin_batch_redemptions(current_setting('t.link'), 100, 0) -> 'items') r),
  (select array_agg(id order by id) from (values (current_setting('t.ada')), (current_setting('t.bo'))) v(id)),
  'a batch lists each account that redeemed its code'
);
select is(
  (select r - 'redeemedAt'::text
   from jsonb_array_elements(public.admin_batch_redemptions(current_setting('t.link'), 100, 0) -> 'items') r
   where r ->> 'accountId' = current_setting('t.ada')),
  current_setting('t.ada_row')::jsonb || jsonb_build_object('code', current_setting('t.code')),
  'with its name, username and email, and the code it redeemed'
);
select is(
  (select row((b ->> 'total')::integer, jsonb_array_length(b -> 'items'))::text
   from public.admin_batch_redemptions(current_setting('t.link'), 1, 1) b),
  '(2,1)',
  'a page at a time, with how many there are in all'
);
select tests.act_as(current_setting('t.ada')::uuid);
select throws_ok(
  format($$ select public.admin_batch_redemptions(%L, 10, 0) $$, current_setting('t.link')),
  '42501', null,
  'no account reads who redeemed a batch as an admin does'
);
select tests.act_as_service_role();

-- Deleting a batch

select set_config('t.redeemed', (
  select code from public.admin_make_codes(current_setting('t.admin')::uuid, current_setting('t.kept'), null, 'supporter', null, null, 1, 1) code
), true);
select set_config('t.part', (
  select code from public.admin_make_codes(current_setting('t.admin')::uuid, current_setting('t.kept'), null, 'supporter', null, null, 1, 5) code
), true);
select public.admin_make_codes(current_setting('t.admin')::uuid, current_setting('t.kept'), null, 'supporter', null, null, 2, 1);
select tests.act_as(current_setting('t.cy')::uuid);
select public.redeem_code(current_setting('t.redeemed'));
select public.redeem_code(current_setting('t.part'));

select tests.act_as(current_setting('t.ada')::uuid);
select throws_ok(
  format($$ select public.admin_delete_codes(%L) $$, current_setting('t.kept')),
  '42501', null,
  'no account deletes a batch as an admin does'
);
select tests.act_as_service_role();
select is(
  public.admin_delete_codes(current_setting('t.kept')),
  jsonb_build_object('deleted', 2, 'ended', 1),
  'an admin deletes a batch: the codes never redeemed are deleted, and a code with uses left ends'
);
select is(
  (select array_agg(code order by code) from public.admin_batch_codes(current_setting('t.kept')) where not redeemable),
  (select array_agg(code order by code) from (values (current_setting('t.redeemed')), (current_setting('t.part'))) v(code)),
  'the codes redeemed stay listed, none of them redeemable'
);
select tests.act_as(current_setting('t.bo')::uuid);
select throws_ok(
  $$ select public.redeem_code(current_setting('t.part')) $$,
  'P0002', null,
  'so a code with uses left no longer redeems'
);
select tests.act_as_service_role();
select is(
  (select count(*)::integer from public.entitlements e where e.user_id = current_setting('t.cy')::uuid and e.source = 'promo'),
  2,
  'while the account that redeemed its codes keeps what they gave'
);

select public.admin_make_codes(current_setting('t.admin')::uuid, current_setting('t.unused'), null, 'supporter', null, null, 3, 1);
select is(
  public.admin_delete_codes(current_setting('t.unused')),
  jsonb_build_object('deleted', 3, 'ended', 0),
  'a batch none of whose codes was redeemed is deleted whole'
);
select is(
  (select count(*)::integer from jsonb_array_elements(public.admin_batches(100, 0) -> 'items') b
   where b ->> 'batch' = current_setting('t.unused')),
  0,
  'and is no longer listed'
);
select is(
  public.admin_delete_codes('No such batch ' || gen_random_uuid()),
  jsonb_build_object('deleted', 0, 'ended', 0),
  'a batch that is not there deletes nothing'
);

select * from finish();
rollback;
