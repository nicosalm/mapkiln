begin;
select plan(10);

select set_config('t.new', tests.create_user('New')::text, true);
select set_config('t.old', tests.create_user('Old')::text, true);
select set_config('t.voter', tests.create_user('Voter')::text, true);
select set_config('t.fresh', tests.create_user('Fresh')::text, true);
select tests.age_account(current_setting('t.old')::uuid);
select tests.age_account(current_setting('t.voter')::uuid);
select set_config('t.young', gen_random_uuid()::text, true);
select set_config('t.holt', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.new')::uuid);
select public.create_world(current_setting('t.young')::uuid, 'Young');
select tests.act_as(current_setting('t.old')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');

-- Listing waits for an account to be old enough

select tests.act_as(current_setting('t.new')::uuid);
select is(
  tests.hint_of($$ select public.set_visibility(current_setting('t.young')::uuid, 'listed') $$),
  'listingAge',
  'an account a moment old may not list a world'
);
select lives_ok(
  $$ select public.set_visibility(current_setting('t.young')::uuid, 'link') $$,
  'it may still open a world to its link'
);
select tests.act_as(current_setting('t.old')::uuid);
select lives_ok(
  $$ select public.set_visibility(current_setting('t.holt')::uuid, 'listed') $$,
  'an account old enough lists one'
);

-- Votes wait for an account to be a day old

select tests.act_as(current_setting('t.fresh')::uuid);
select is(
  tests.hint_of($$ select public.vote_for_world(current_setting('t.holt')::uuid, true) $$),
  'votingAge',
  'an account a moment old may not vote'
);
select tests.act_as(current_setting('t.voter')::uuid);
select is(
  public.vote_for_world(current_setting('t.holt')::uuid, true),
  1,
  'one a day old does'
);
select is(
  public.vote_for_world(current_setting('t.holt')::uuid, false),
  0,
  'and takes it back'
);

-- Flags: the first is told apart, and an account flags only so many a day

select tests.act_as(current_setting('t.fresh')::uuid);
select is(
  public.flag_world(current_setting('t.holt')::uuid, 'offensive', null),
  true,
  'the first flag on a world says so, for staff to be told'
);
select tests.act_as(current_setting('t.voter')::uuid);
select is(
  public.flag_world(current_setting('t.holt')::uuid, 'spam', null),
  false,
  'a second while it waits for review does not'
);
select tests.act_as_postgres();
insert into private.rate_counts (user_id, kind, window_start, count)
values (current_setting('t.fresh')::uuid, 'flags', date_trunc('day', now(), 'UTC'), private.flags_per_day())
on conflict (user_id, kind) do update set count = excluded.count, window_start = excluded.window_start;
select tests.act_as(current_setting('t.fresh')::uuid);
select is(
  tests.hint_of($$ select public.flag_world(current_setting('t.holt')::uuid, 'other', null) $$),
  'flags',
  'past its day''s flags an account is refused, the hint naming the limit'
);
select tests.act_as_postgres();
select is(
  (select count(*)::integer from public.reports where world_id = current_setting('t.holt')::uuid and status = 'open'),
  2,
  'and nothing is hidden by flags: they wait for staff'
);

select * from finish();
rollback;
