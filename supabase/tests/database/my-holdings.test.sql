begin;
select plan(3);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
insert into public.entitlements (user_id, source, tier, reason, granted_by, starts_at, ends_at) values
  (current_setting('t.ada')::uuid, 'grant', 'supporter', 'Running', gen_random_uuid(), now() - interval '1 day', null),
  (current_setting('t.ada')::uuid, 'grant', 'supporter', 'Not begun', gen_random_uuid(), now() + interval '1 day', null),
  (current_setting('t.ada')::uuid, 'grant', 'supporter', 'Ended', gen_random_uuid(), now() - interval '2 days', now() - interval '1 day');

select tests.act_as(current_setting('t.ada')::uuid);
select set_eq(
  $$ select tier, running from public.my_holdings() $$,
  $$ values ('supporter', true), ('supporter', false), ('supporter', false) $$,
  'an account reads its rows, each running or not by the database''s clock'
);
select tests.act_as(current_setting('t.bo')::uuid);
select is((select count(*)::integer from public.my_holdings()), 0, 'and no one else''s');
select tests.act_as_anon();
select throws_ok($$ select * from public.my_holdings() $$, '42501', null, 'a visitor has none to read');

select * from finish();
rollback;
