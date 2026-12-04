begin;
select plan(9);

select set_config('t.ada', tests.create_user('Ada')::text, true);

-- Being seen

select tests.act_as(current_setting('t.ada')::uuid);
select public.note_seen();
select tests.act_as_postgres();
select ok(
  (select last_seen_at from public.profiles where id = current_setting('t.ada')::uuid) is not null,
  'a session notes that its account was seen'
);
update public.profiles set last_seen_at = now() - interval '30 minutes' where id = current_setting('t.ada')::uuid;
select tests.act_as(current_setting('t.ada')::uuid);
select public.note_seen();
select tests.act_as_postgres();
select ok(
  (select last_seen_at from public.profiles where id = current_setting('t.ada')::uuid) < now() - interval '29 minutes',
  'at most once an hour'
);
update public.profiles set last_seen_at = now() - interval '2 hours' where id = current_setting('t.ada')::uuid;
select tests.act_as(current_setting('t.ada')::uuid);
select public.note_seen();
select tests.act_as_postgres();
select ok(
  (select last_seen_at from public.profiles where id = current_setting('t.ada')::uuid) >= now(),
  'and again once the hour has passed'
);
select tests.act_as_anon();
select throws_ok($$ select public.note_seen() $$, '42501', null, 'a visitor is never noted');

-- The stats

select tests.act_as(current_setting('t.ada')::uuid);
select throws_ok($$ select public.admin_stats(30) $$, '42501', null, 'an account reads no stats');

select tests.act_as_service_role();
select set_config('t.before', public.admin_stats(30)::text, true);
select is(
  jsonb_array_length(current_setting('t.before')::jsonb -> 'signups'),
  30,
  'sign-ups are counted a day, for as many days as asked'
);

-- Two accounts whose first week is over: one came back after it, one did not.
select tests.act_as_postgres();
select set_config('t.back', tests.create_user('Back')::text, true);
select set_config('t.gone', tests.create_user('Gone')::text, true);
update auth.users set created_at = now() - interval '10 days'
where id in (current_setting('t.back')::uuid, current_setting('t.gone')::uuid);
update public.profiles set last_seen_at = now() - interval '2 days' where id = current_setting('t.back')::uuid;
update public.profiles set last_seen_at = now() - interval '9 days' where id = current_setting('t.gone')::uuid;
select tests.act_as_service_role();
select set_config('t.after', public.admin_stats(30)::text, true);
select is(
  (current_setting('t.after')::jsonb ->> 'firstWeekCohort')::integer
    - (current_setting('t.before')::jsonb ->> 'firstWeekCohort')::integer,
  2,
  'the accounts whose first week is over are counted'
);
select is(
  (current_setting('t.after')::jsonb ->> 'firstWeekReturned')::integer
    - (current_setting('t.before')::jsonb ->> 'firstWeekReturned')::integer,
  1,
  'and those seen a week or more after they signed up'
);
select is(
  (current_setting('t.after')::jsonb ->> 'accounts')::integer
    - (current_setting('t.before')::jsonb ->> 'accounts')::integer,
  2,
  'and every account'
);

select * from finish();
rollback;
