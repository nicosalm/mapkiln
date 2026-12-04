begin;
select plan(11);

select set_config('t.buyer', tests.create_user('Buyer')::text, true);
select set_config('t.session', 'cs_test_' || gen_random_uuid(), true);
select set_config('t.payment', 'pi_test_' || gen_random_uuid(), true);
select set_config('t.sold_before', (public.founder_offer() ->> 'sold'), true);

select tests.act_as_anon();
select is(
  (select jsonb_build_object('places', o -> 'places', 'open', o -> 'open') from public.founder_offer() o),
  '{"places": 200, "open": true}'::jsonb,
  'anyone reads the offer: its places, and that it is open'
);

select tests.act_as(current_setting('t.buyer')::uuid);
select throws_ok(
  $$ select public.record_founder_purchase((select auth.uid()), 'cs_mine', 'pi_mine') $$,
  '42501', null,
  'no account records a purchase of its own'
);
select throws_ok(
  $$ select public.end_founder_purchase('pi_any') $$,
  '42501', null,
  'nor ends one'
);

select tests.act_as_service_role();
select is(
  public.record_founder_purchase(current_setting('t.buyer')::uuid, current_setting('t.session'), current_setting('t.payment')),
  'recorded',
  'a paid checkout is recorded as the founder lifetime'
);
select is(
  public.record_founder_purchase(current_setting('t.buyer')::uuid, current_setting('t.session'), current_setting('t.payment')),
  'already',
  'and the same checkout again adds nothing'
);
select is(
  public.record_founder_purchase(gen_random_uuid(), 'cs_test_' || gen_random_uuid(), 'pi_test_' || gen_random_uuid()),
  'no_account',
  'a checkout for an account deleted since is told apart'
);
select is(
  (public.founder_offer() ->> 'sold')::integer - current_setting('t.sold_before')::integer,
  1,
  'a place is sold'
);
select tests.act_as_postgres();
select ok(private.holds_founder(current_setting('t.buyer')::uuid), 'and the buyer holds the founder lifetime and its mark');

select tests.act_as_service_role();
select ok(public.end_founder_purchase(current_setting('t.payment')), 'a refund or dispute ends it');
select tests.act_as_postgres();
select is(
  jsonb_build_object(
    'founder', private.holds_founder(current_setting('t.buyer')::uuid),
    'returned', (public.founder_offer() ->> 'sold')::integer = current_setting('t.sold_before')::integer
  ),
  '{"founder": false, "returned": true}'::jsonb,
  'the mark goes, and the place returns'
);

update public.entitlement_config set config = config || '{"founderSalesEnd": "2000-01-01T00:00:00Z"}';
select is((public.founder_offer() ->> 'open')::boolean, false, 'the offer closes on the day config names');

select * from finish();
rollback;
