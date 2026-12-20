-- A guest's worlds claimed into an account (PLAN D21, D90): past the plan's limit and its hourly
-- rate only in the account's first day, when signing up brings a browser's worlds in. Later, a
-- claim is held as a new world is, so calling it directly makes no room past the plan.
begin;
select plan(6);

select set_config('t.new', tests.create_user()::text, true);
select set_config('t.quota', private.quota_of(current_setting('t.new')::uuid, 'maxWorlds')::text, true);
select tests.act_as(current_setting('t.new')::uuid);
select lives_ok(
  $$ do $do$ begin
    for world in 1 .. current_setting('t.quota')::integer + 2 loop
      perform public.claim_world(gen_random_uuid(), 'A guest''s');
    end loop;
  end $do$ $$,
  'a new account claims a guest''s worlds past its plan''s limit'
);

select set_config('t.old', tests.create_user()::text, true);
select tests.age_account(current_setting('t.old')::uuid, private.claim_account_days());
select tests.act_as(current_setting('t.old')::uuid);
select lives_ok(
  $$ do $do$ begin
    for world in 1 .. current_setting('t.quota')::integer loop
      perform set_config('t.claimed', gen_random_uuid()::text, true);
      perform public.claim_world(current_setting('t.claimed')::uuid, 'A guest''s');
    end loop;
  end $do$ $$,
  'an older account claims up to its plan''s limit'
);
select is(
  tests.hint_of($$ select public.claim_world(gen_random_uuid(), 'One more') $$),
  'maxWorlds',
  'and no further, the refusal naming the limit'
);
select tests.act_as_postgres();
select is(
  (select count from private.rate_counts
   where user_id = current_setting('t.old')::uuid and kind = 'newWorlds'),
  current_setting('t.quota')::integer,
  'its claims count toward the hourly rate of new worlds'
);
select tests.act_as(current_setting('t.old')::uuid);
select lives_ok(
  $$ select public.claim_world(current_setting('t.claimed')::uuid, 'A guest''s') $$,
  'a world it already holds, claimed again, is still the same world'
);

select set_config('t.rated', tests.create_user()::text, true);
select tests.age_account(current_setting('t.rated')::uuid, private.claim_account_days());
select tests.act_as_postgres();
insert into private.rate_counts (user_id, kind, window_start, count)
values (current_setting('t.rated')::uuid, 'newWorlds', date_trunc('hour', now(), 'UTC'), private.new_worlds_per_hour());
select tests.act_as(current_setting('t.rated')::uuid);
select is(
  tests.hint_of($$ select public.claim_world(gen_random_uuid(), 'A guest''s') $$),
  'newWorlds',
  'an older account at its hourly rate is refused a claim'
);

select * from finish();
rollback;
