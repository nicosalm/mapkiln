begin;
select plan(11);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.cy', tests.create_user('Cy')::text, true);
select set_config('t.admin', gen_random_uuid()::text, true);
select set_config('t.ada_username', (select username from public.profiles where id = current_setting('t.ada')::uuid), true);

select tests.act_as_anon();
select throws_ok(
  $$ select public.report_account(current_setting('t.ada')::uuid, 'photo', '') $$,
  '42501', null,
  'a visitor reports no one'
);

select tests.act_as(current_setting('t.bo')::uuid);
select is(
  public.report_account(current_setting('t.ada')::uuid, 'photo', '  A slur in it  '),
  current_setting('t.ada_username'),
  'an account reports another, the first report waiting naming it'
);
select is(public.my_account_report(current_setting('t.ada')::uuid), 'photo', 'and reads what it reported it as');
select throws_ok(
  $$ select public.report_account(current_setting('t.ada')::uuid, 'name', '') $$,
  '23505', null,
  'once only'
);
select throws_ok(
  $$ select public.report_account(current_setting('t.bo')::uuid, 'spam', '') $$,
  '22023', null,
  'and never itself'
);
select throws_ok(
  $$ select public.report_account(current_setting('t.cy')::uuid, 'rude', '') $$,
  '23514', null,
  'for one of the reasons there are'
);
select throws_ok($$ select * from public.account_reports $$, '42501', null, 'and reads no one''s reports');

select tests.act_as(current_setting('t.cy')::uuid);
select is(public.report_account(current_setting('t.ada')::uuid, 'name', ''), null, 'a second report is not the first waiting');

select tests.act_as_postgres();
update public.account_reports set created_at = created_at - interval '1 minute'
where account_id = current_setting('t.ada')::uuid and reporter_id = current_setting('t.bo')::uuid;
select tests.act_as_service_role();
select is(
  (select jsonb_path_query_array(a, '$.items[*] ? (@.id == $id).reports[*].kind', jsonb_build_object('id', current_setting('t.ada')))
   from public.admin_reported_accounts(100, 0) a),
  '["name", "photo"]'::jsonb,
  'staff read the account''s reports waiting, the newest first'
);
select is(public.admin_dismiss_account_reports(current_setting('t.ada')::uuid, current_setting('t.admin')::uuid), 2, 'and dismiss them');
select is(
  (select jsonb_path_query_array(a, '$.items[*].id') @> jsonb_build_array(current_setting('t.ada'))
   from public.admin_reported_accounts(100, 0) a),
  false,
  'which takes the account out of the queue'
);

select * from finish();
rollback;
