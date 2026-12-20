begin;
select plan(32);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select tests.age_account(current_setting('t.ada')::uuid);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select tests.age_account(current_setting('t.bo')::uuid);
select set_config('t.admin', gen_random_uuid()::text, true);
select set_config('t.holt', gen_random_uuid()::text, true);
select set_config('t.fen', gen_random_uuid()::text, true);
select set_config('t.carrow', gen_random_uuid()::text, true);
select set_config('t.wick', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');
select public.create_world(current_setting('t.fen')::uuid, 'Fen');
select public.create_world(current_setting('t.carrow')::uuid, 'Carrow');
select public.set_visibility(current_setting('t.holt')::uuid, 'listed');
select public.set_visibility(current_setting('t.fen')::uuid, 'link');
select public.set_visibility(current_setting('t.carrow')::uuid, 'listed');

-- A notice on a world, as the form sends one.
create function pg_temp.notify(p_world uuid, p_email text default 'rae@example.com', p_signature text default 'Rae Marsh')
returns void
language sql
as $$
  select public.file_copyright_notice(
    p_world, '  The Atlas of Holt, 2019.  ', 'Its coast and place names copy plate 4.', 'Rae Marsh', p_email,
    '', null, p_signature
  );
$$;

-- The world's entry in a list of the admin area, if it has one.
create function pg_temp.listed_in(p_list jsonb, p_world uuid)
returns jsonb
language sql
as $$ select q from jsonb_array_elements(p_list -> 'items') q where q ->> 'id' = p_world::text $$;

-- The notice waiting on a world, which a takedown for copyright is made from.
create function pg_temp.waiting_notice(p_world uuid)
returns uuid
language sql
as $$
  select r.id from public.reports r
  where r.world_id = p_world and r.status = 'open' and r.details ? 'notice'
  order by r.created_at, r.id
  limit 1
$$;

-- A notice

select tests.act_as_anon();
select lives_ok(
  $$ select pg_temp.notify(current_setting('t.holt')::uuid) $$,
  'anyone sends a notice that a world infringes, with no account'
);
select throws_ok(
  $$ select pg_temp.notify(current_setting('t.holt')::uuid, 'rae@example.com', '  ') $$,
  '23514', null,
  'not without a signature'
);
select throws_ok(
  $$ select pg_temp.notify(current_setting('t.holt')::uuid, 'rae.example.com') $$,
  '23514', null,
  'nor without an address to be reached at'
);
select throws_ok(
  $$ select public.file_copyright_notice(current_setting('t.holt')::uuid, repeat('x', 2001), 'Its coast.', 'Rae', 'rae@example.com', null, null, 'Rae') $$,
  '23514', null,
  'nor at more than a page''s length'
);
select throws_ok(
  $$ select pg_temp.notify(gen_random_uuid()) $$,
  'P0002', null,
  'nor about a world that is not there'
);
select throws_ok(
  $$ select * from public.reports $$,
  '42501', null,
  'and reads no notice back'
);
select tests.act_as_postgres();
select is(
  (select details -> 'notice' from public.reports where world_id = current_setting('t.holt')::uuid),
  jsonb_build_object(
    'work', 'The Atlas of Holt, 2019.', 'infringing', 'Its coast and place names copy plate 4.',
    'name', 'Rae Marsh', 'email', 'rae@example.com', 'signature', 'Rae Marsh'
  ),
  'the notice is kept as written, trimmed, without the parts left empty'
);
select is(
  (select reporter_id from public.reports where world_id = current_setting('t.holt')::uuid),
  null,
  'and is no account''s flag'
);
select tests.act_as(current_setting('t.bo')::uuid);
select pg_temp.notify(current_setting('t.fen')::uuid);
select pg_temp.notify(current_setting('t.fen')::uuid);
select pg_temp.notify(current_setting('t.fen')::uuid);
select pg_temp.notify(current_setting('t.fen')::uuid);
select pg_temp.notify(current_setting('t.fen')::uuid);
-- Regression: a world refused notices once five waited, and anyone could file five that a real
-- claimant would then be refused behind.
select lives_ok(
  $$ select pg_temp.notify(current_setting('t.fen')::uuid) $$,
  'a notice is taken however many already wait on the world'
);

-- The queue and the takedown

select tests.act_as_service_role();
select is(
  pg_temp.listed_in(public.admin_flagged(25, 0), current_setting('t.holt')::uuid) -> 'flags' -> 0 -> 'notice' ->> 'email',
  'rae@example.com',
  'a notice waits in the admin area''s queue, whole'
);
select is(
  public.admin_take_down(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid, 'A notice says its coast copies the Atlas of Holt.', 'copyright', pg_temp.waiting_notice(current_setting('t.holt')::uuid))
    - 'ownerEmail',
  jsonb_build_object('ownerId', current_setting('t.ada'), 'worldName', 'Holt', 'strikes', 1, 'closes', false),
  'a takedown for copyright is a strike against the world''s owner'
);
select throws_ok(
  $$ select public.admin_take_down(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid, 'Again', 'copyright', gen_random_uuid()) $$,
  '23514', null,
  'a world already taken down is not taken down again'
);
select is(
  (select t.kind from public.reports r join public.takedowns t on t.id = r.takedown_id where r.world_id = current_setting('t.holt')::uuid),
  'copyright',
  'the notice is closed by the takedown and tied to it'
);
select is(
  pg_temp.listed_in(public.admin_taken_down(25, 0), current_setting('t.holt')::uuid) - 'takenAt' - 'ownerName',
  jsonb_build_object(
    'id', current_setting('t.holt'), 'name', 'Holt', 'ownerId', current_setting('t.ada'),
    'reason', 'A notice says its coast copies the Atlas of Holt.', 'kind', 'copyright', 'strikes', 1,
    'counteredAt', null, 'counter', null, 'counterSentAt', null
  ),
  'the worlds taken down say what for, and how many strikes stand against the owner'
);

-- The answer

select tests.act_as(current_setting('t.ada')::uuid);
select is(
  (select takedown_kind from public.world_sharing(current_setting('t.holt')::uuid)),
  'copyright',
  'the owner''s share settings say it was taken down for copyright'
);
select results_eq(
  $$ select world_name, reason, countered_at from public.my_copyright_takedowns() $$,
  $$ values ('Holt', 'A notice says its coast copies the Atlas of Holt.', null::timestamptz) $$,
  'and the owner is given the takedowns to answer'
);
select tests.act_as(current_setting('t.bo')::uuid);
select is_empty($$ select 1 from public.my_copyright_takedowns() $$, 'which are no one else''s to see');
select throws_ok(
  $$ select public.file_counter_notice(current_setting('t.holt')::uuid, 'Bo', '1 Mill Lane', '555 0100', 'Bo') $$,
  'P0002', null,
  'or to answer'
);
select tests.act_as_anon();
select throws_ok(
  $$ select public.file_counter_notice(current_setting('t.holt')::uuid, 'Ada', '1 Mill Lane', '555 0100', 'Ada') $$,
  '42501', null,
  'and no one answers without signing in'
);
select tests.act_as(current_setting('t.ada')::uuid);
select throws_ok(
  $$ select public.file_counter_notice(current_setting('t.holt')::uuid, 'Ada Lane', '1 Mill Lane, Holt', ' ', 'Ada Lane') $$,
  '23514', null,
  'a counter-notice gives a telephone number'
);
select lives_ok(
  $$ select public.file_counter_notice(current_setting('t.holt')::uuid, ' Ada Lane ', '1 Mill Lane, Holt', '555 0100', 'Ada Lane') $$,
  'the owner answers with a counter-notice'
);
select throws_ok(
  $$ select public.file_counter_notice(current_setting('t.holt')::uuid, 'Ada Lane', '1 Mill Lane, Holt', '555 0100', 'Ada Lane') $$,
  'P0002', null,
  'once'
);
select isnt(
  (select countered_at from public.my_copyright_takedowns()),
  null,
  'and is shown that it was sent'
);

select tests.act_as_service_role();
select is(
  public.admin_counter_notice(current_setting('t.holt')::uuid) - 'counteredAt',
  jsonb_build_object(
    'worldName', 'Holt',
    'counter', jsonb_build_object('name', 'Ada Lane', 'address', '1 Mill Lane, Holt', 'phone', '555 0100', 'signature', 'Ada Lane'),
    'claimants', jsonb_build_array('rae@example.com')
  ),
  'staff are given the answer and whom to send it on to'
);
select is(public.admin_mark_counter_sent(current_setting('t.holt')::uuid), true, 'and mark it sent');
select is(
  (select status from public.reports where world_id = current_setting('t.holt')::uuid),
  'countered',
  'the notice is marked as answered'
);

-- Lifted

select is(public.admin_lift_takedown(current_setting('t.holt')::uuid), true, 'an admin lifts the takedown');
select is(
  (select status from public.reports where world_id = current_setting('t.holt')::uuid),
  'restored',
  'which marks the notice restored'
);
select tests.act_as(current_setting('t.ada')::uuid);
select is_empty($$ select 1 from public.my_copyright_takedowns() $$, 'and leaves the owner nothing to answer');

-- Strikes

select tests.act_as_service_role();
select is(
  public.admin_take_down(current_setting('t.fen')::uuid, current_setting('t.admin')::uuid, 'Spam', 'policy', null) -> 'closes',
  'false'::jsonb,
  'a takedown for a breach of the terms is no strike, and one lifted counts no longer'
);
select tests.act_as_anon();
select pg_temp.notify(current_setting('t.holt')::uuid);
select pg_temp.notify(current_setting('t.carrow')::uuid);
select tests.act_as_service_role();
select public.admin_take_down(current_setting('t.holt')::uuid, current_setting('t.admin')::uuid, 'A second notice', 'copyright', pg_temp.waiting_notice(current_setting('t.holt')::uuid));
select public.admin_take_down(current_setting('t.carrow')::uuid, current_setting('t.admin')::uuid, 'A notice', 'copyright', pg_temp.waiting_notice(current_setting('t.carrow')::uuid));
select tests.act_as(current_setting('t.ada')::uuid);
select public.trash_world(current_setting('t.carrow')::uuid);
select tests.act_as_postgres();
delete from public.worlds where id = current_setting('t.carrow')::uuid;
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.wick')::uuid, 'Wick');
select tests.act_as_anon();
select pg_temp.notify(current_setting('t.wick')::uuid);
select tests.act_as_postgres();
select is(
  (select count(*)::integer from public.takedowns where owner_id = current_setting('t.ada')::uuid and kind = 'copyright' and world_id is null),
  1,
  'a strike outlives its world'
);
select tests.act_as_service_role();
select is(
  public.admin_take_down(current_setting('t.wick')::uuid, current_setting('t.admin')::uuid, 'A notice', 'copyright', pg_temp.waiting_notice(current_setting('t.wick')::uuid)) - 'ownerEmail' - 'ownerId',
  jsonb_build_object('worldName', 'Wick', 'strikes', 3, 'closes', true),
  'the third standing strike closes the account'
);

select * from finish();
rollback;
