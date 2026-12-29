begin;
select plan(13);

select set_config('t.member', tests.create_user('Member')::text, true);
update public.site_settings set notice = null, signups_paused = false;

select public.admin_set_notice(null, 'Saving may be slow today.');
select tests.act_as(current_setting('t.member')::uuid);
select is(public.site_status() ->> 'notice', 'Saving may be slow today.', 'anyone may read the notice');
select throws_ok($$ select public.admin_set_notice(null, 'Mine') $$, '42501', null, 'and only the admin area sets it');
select throws_ok($$ select public.admin_pause_signups(null, true) $$, '42501', null, 'or pauses new accounts');
select throws_ok($$ select public.admin_signups(current_date, 1, 10) $$, '42501', null, 'or lists who signed up');
select tests.act_as_postgres();
select throws_ok(
  $$ select public.admin_set_notice(null, repeat('a', private.notice_max_length() + 1)) $$, '23514', null,
  'a notice is one line'
);

select public.admin_pause_signups(null, true);
select is((public.site_status() ->> 'signupsPaused')::boolean, true, 'that new accounts are paused is told');
select throws_ok($$ select tests.create_user('Late') $$, '42501', 'new accounts are paused', 'none is made while they are');
select lives_ok(
  $$ update auth.users set last_sign_in_at = now() where id = current_setting('t.member')::uuid $$,
  'and those there are sign in'
);
select public.admin_pause_signups(null, false);
select lives_ok($$ select tests.create_user('Early') $$, 'made again once they are resumed');

-- A day of its own, long before any other account here.
select set_config('t.first', tests.create_user('First')::text, true);
select set_config('t.second', tests.create_user('Second')::text, true);
select set_config('t.next', tests.create_user('Next')::text, true);
update auth.users set created_at = '2001-02-03 00:00Z', raw_app_meta_data = '{"provider": "github"}' where id = current_setting('t.first')::uuid;
update auth.users set created_at = '2001-02-03 23:59Z', raw_app_meta_data = '{"provider": "google"}' where id = current_setting('t.second')::uuid;
update auth.users set created_at = '2001-02-04 00:00Z' where id = current_setting('t.next')::uuid;
update public.profiles set last_seen_at = '2001-02-10' where id = current_setting('t.first')::uuid;
select is(
  (select jsonb_agg(item ->> 'id') from jsonb_array_elements(public.admin_signups('2001-02-03', 1, 10) -> 'items') item),
  jsonb_build_array(current_setting('t.first'), current_setting('t.second')),
  'a day''s sign-ups are those of its 24 hours in UTC, the earliest first'
);
select is(
  public.admin_signups('2001-02-03', 1, 1) - 'items',
  '{"total": 2, "returned": 1, "withWorlds": 0, "methods": [{"count": 1, "method": "github"}, {"count": 1, "method": "google"}]}'::jsonb,
  'with how many came back, made a world and signed up which way, however few are listed'
);
select is(jsonb_array_length(public.admin_signups('2001-02-03', 1, 1) -> 'items'), 1, 'no more are listed than asked for');
select is((public.admin_signups('2001-02-03', 7, 10) ->> 'total')::integer, 3, 'and a week''s are its seven days''');

select * from finish();
rollback;
