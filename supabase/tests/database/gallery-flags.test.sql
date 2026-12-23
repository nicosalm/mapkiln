begin;
select plan(24);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select tests.age_account(current_setting('t.ada')::uuid);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select tests.age_account(current_setting('t.bo')::uuid);
select set_config('t.cy', tests.create_user('Cy')::text, true);
select tests.age_account(current_setting('t.cy')::uuid);
select set_config('t.admin', gen_random_uuid()::text, true);
select set_config('t.holt', gen_random_uuid()::text, true);
select set_config('t.fen', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');
select public.create_world(current_setting('t.fen')::uuid, 'Fen');
select public.set_visibility(current_setting('t.holt')::uuid, 'listed');

-- The world's entry in the admin area's queue, if it has one.
create function pg_temp.queued(p_world uuid)
returns jsonb
language sql
as $$ select q from jsonb_array_elements(public.admin_flagged(25, 0) -> 'items') q where q ->> 'id' = p_world::text $$;

-- Flags

select tests.act_as_anon();
select throws_ok(
  $$ select public.flag_world(current_setting('t.holt')::uuid, 'spam', null) $$,
  '42501', null,
  'no one flags a world without signing in'
);
select tests.act_as(current_setting('t.bo')::uuid);
select lives_ok(
  $$ select public.flag_world(current_setting('t.holt')::uuid, 'offensive', '  Slurs in the place names.  ') $$,
  'someone signed in flags a world in the gallery, with a reason'
);
select is(public.my_flag(current_setting('t.holt')::uuid), 'offensive', 'and is told what they flagged it as');
select throws_ok(
  $$ select public.flag_world(current_setting('t.holt')::uuid, 'spam', null) $$,
  '23505', null,
  'once'
);
select throws_ok(
  $$ select public.flag_world(current_setting('t.fen')::uuid, 'spam', null) $$,
  'P0002', null,
  'only a world in the gallery is flagged'
);
select throws_ok(
  $$ select public.flag_world(current_setting('t.holt')::uuid, 'other', repeat('x', 501)) $$,
  '23514', null,
  'with a note of a few lines at most'
);
select throws_ok(
  $$ select * from public.reports $$,
  '42501', null,
  'no one reads the flags but the admin area'
);
select throws_ok(
  $$ select public.admin_flagged(25, 0) $$,
  '42501', null,
  'whose queue is the service role''s alone'
);

-- The queue

select tests.act_as_service_role();
select is(
  (pg_temp.queued(current_setting('t.holt')::uuid) -> 'flags' -> 0 ->> 'note'),
  'Slurs in the place names.',
  'a world flagged waits in the admin area''s queue, with each flag''s note'
);
select is(
  public.admin_dismiss_reports(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid),
  1,
  'an admin dismisses its flags'
);
select is(pg_temp.queued(current_setting('t.holt')::uuid), null, 'which leaves the queue');
select tests.act_as(current_setting('t.cy')::uuid);
select public.flag_world(current_setting('t.holt')::uuid, 'spam', null);

-- Taken down

select tests.act_as_service_role();
select is(
  public.admin_take_down(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid, 'Hateful names', 'policy', null) ->> 'ownerEmail',
  tests.email_of(current_setting('t.ada')::uuid),
  'an admin takes a world down, and is given its owner''s address to tell them why'
);
-- Regression: a flag carries no details, and a takedown that closed only reports with details
-- not naming a notice left every flag open.
select is(pg_temp.queued(current_setting('t.holt')::uuid), null, 'its flags close as it is taken down');
select is(
  (select status from public.reports where world_id = current_setting('t.holt')::uuid and reporter_id = current_setting('t.cy')::uuid),
  'taken_down',
  'each closed as taken down'
);
select is(
  (select visibility from public.worlds where id = current_setting('t.holt')::uuid),
  'private',
  'the world is made private'
);
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.public_world(current_setting('t.holt')) $$,
  'so it is in the gallery no longer, nor opens from it'
);
select tests.act_as(current_setting('t.ada')::uuid);
select is(
  tests.hint_of($$ select public.set_visibility(current_setting('t.holt')::uuid, 'listed') $$),
  'takedown',
  'its owner may not share it again, and is told it was taken down'
);
select is(
  (select takedown_reason from public.world_sharing(current_setting('t.holt')::uuid)),
  'Hateful names',
  'their share settings say why'
);
select lives_ok(
  $$ select public.set_visibility(current_setting('t.holt')::uuid, 'private') $$,
  'and it may be kept private'
);
select tests.act_as_service_role();
select is(
  (public.admin_account(current_setting('t.ada')::uuid) -> 'worlds') @> jsonb_build_array(
    jsonb_build_object('id', current_setting('t.holt'), 'takedownReason', 'Hateful names')
  ),
  true,
  'the admin area shows why on the owner''s page'
);

-- Lifted

select is(
  (select t ->> 'reason' from jsonb_array_elements(public.admin_taken_down(25, 0) -> 'items') t where t ->> 'id' = current_setting('t.holt')),
  'Hateful names',
  'the admin area lists the worlds taken down, each with why'
);
select ok(public.admin_lift_takedown(current_setting('t.holt')::uuid), 'an admin lifts the takedown');
select is_empty(
  $$ select 1 from jsonb_array_elements(public.admin_taken_down(25, 0) -> 'items') t where t ->> 'id' = current_setting('t.holt') $$,
  'which takes it off that list'
);
select tests.act_as(current_setting('t.ada')::uuid);
select lives_ok(
  $$ select public.set_visibility(current_setting('t.holt')::uuid, 'listed') $$,
  'and its owner may share it again'
);

select * from finish();
rollback;
