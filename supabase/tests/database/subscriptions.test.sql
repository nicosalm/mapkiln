begin;
select plan(14);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.cy', tests.create_user('Cy')::text, true);

select tests.act_as_service_role();
select is(
  public.record_subscription(current_setting('t.ada')::uuid, 'cus_ada', 'sub_ada', now() - interval '1 day', null),
  'recorded',
  'the webhook records a subscription for its account'
);
select is(
  public.record_subscription(current_setting('t.ada')::uuid, 'cus_ada', 'sub_ada', now() - interval '1 day', null),
  'recorded',
  'and records it again without a second row'
);
select is(
  public.record_subscription(gen_random_uuid(), 'cus_gone', 'sub_gone', now(), null),
  'no_account',
  'and says where its account was deleted in between'
);
select throws_ok(
  $$ select public.record_subscription(current_setting('t.ada')::uuid, 'cus_ada', 'cs_ada', now(), null) $$,
  '23514', null, 'and records nothing but a subscription'
);

select tests.act_as(current_setting('t.ada')::uuid);
select is(
  public.my_billing(), '{"customer": "cus_ada", "subscribed": true}'::jsonb,
  'an account reads its customer, and that its subscription runs'
);
select is(
  (select array_agg(tier) from public.my_holdings()), array['supporter'],
  'and holds Supporter by the one row'
);
select throws_ok(
  $$ select public.delete_my_account() $$, '23514', null,
  'and is not deleted while the subscription renews'
);

select tests.act_as_service_role();
select public.record_subscription(current_setting('t.ada')::uuid, 'cus_ada', 'sub_ada', now() - interval '1 day', now() + interval '20 days');
select tests.act_as(current_setting('t.ada')::uuid);
select is(
  (public.my_billing() ->> 'subscribed')::boolean, true,
  'a subscription cancelled at its period''s end runs until then'
);
select tests.act_as_service_role();
select public.record_subscription(current_setting('t.ada')::uuid, 'cus_ada', 'sub_ada', now() - interval '1 day', now() - interval '1 second');
select tests.act_as(current_setting('t.ada')::uuid);
select is(
  public.my_billing(), '{"customer": "cus_ada", "subscribed": false}'::jsonb,
  'and has ended once its end has passed, the customer kept'
);
select lives_ok($$ select public.delete_my_account() $$, 'and the account may then be deleted');

select tests.act_as(current_setting('t.bo')::uuid);
select is(
  public.my_billing(), '{"customer": null, "subscribed": false}'::jsonb,
  'an account that never subscribed has no customer'
);

select tests.act_as_service_role();
select public.record_subscription(current_setting('t.cy')::uuid, 'cus_cy', 'sub_cy', now(), null);
select throws_ok(
  $$ select public.admin_delete_account(current_setting('t.cy')::uuid) $$, '23514', null,
  'an admin does not delete an account whose subscription renews either'
);

select tests.act_as(current_setting('t.bo')::uuid);
select throws_ok(
  $$ select public.record_subscription(current_setting('t.bo')::uuid, 'cus_bo', 'sub_bo', now(), null) $$,
  '42501', null, 'no one but the webhook records a subscription'
);
select throws_ok(
  $$ select * from public.billing_customers $$, '42501', null,
  'and no one reads the customers but through their own billing'
);

select * from finish();
rollback;
