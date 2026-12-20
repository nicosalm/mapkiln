begin;
select plan(31);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select tests.age_account(current_setting('t.ada')::uuid);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select tests.age_account(current_setting('t.bo')::uuid);
select set_config('t.ada_name', (select username from public.profiles where id = current_setting('t.ada')::uuid), true);
select set_config('t.bo_name', (select username from public.profiles where id = current_setting('t.bo')::uuid), true);
select set_config('t.ada_joined', (select created_at from public.profiles where id = current_setting('t.ada')::uuid)::text, true);
select set_config('t.holt', gen_random_uuid()::text, true);
select set_config('t.fen', gen_random_uuid()::text, true);
select set_config('t.tarn', gen_random_uuid()::text, true);
select set_config('t.moor', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');
select public.create_world(current_setting('t.fen')::uuid, 'Fen');
select public.create_world(current_setting('t.tarn')::uuid, 'Tarn');
select public.set_visibility(current_setting('t.holt')::uuid, 'listed');
select public.set_visibility(current_setting('t.fen')::uuid, 'listed');
select public.set_visibility(current_setting('t.tarn')::uuid, 'listed');
select tests.act_as_postgres();
update public.worlds set listed_at = now() - interval '3 days' where id = current_setting('t.holt')::uuid;
update public.worlds set listed_at = now() - interval '2 days' where id = current_setting('t.fen')::uuid;
update public.worlds set listed_at = now() - interval '1 day' where id = current_setting('t.tarn')::uuid;
select tests.act_as(current_setting('t.bo')::uuid);
select public.create_world(current_setting('t.moor')::uuid, 'Moor');
select public.vote_for_world(current_setting('t.holt')::uuid, true);

create function pg_temp.names(p_cards jsonb)
returns text[]
language sql
as $$ select array_agg(c ->> 'name' order by n) from jsonb_array_elements(p_cards) with ordinality as e(c, n) $$;

-- Anyone may read one

select tests.act_as_anon();
select is(
  public.profile(current_setting('t.ada_name'), 2) ->> 'id',
  current_setting('t.ada'),
  'anyone signed out reads a profile by its username'
);
select is(
  public.profile(' ' || upper(current_setting('t.ada_name')) || ' ', 2) ->> 'id',
  current_setting('t.ada'),
  'the username is read as usernames are, in lower case and trimmed'
);
select is(public.profile('no_one_' || substr(md5(random()::text), 1, 6), 2), null, 'a username no one holds has none');
select is(
  (public.profile(current_setting('t.ada_name'), 2) ->> 'memberSince')::timestamptz,
  current_setting('t.ada_joined')::timestamptz,
  'it says when the account joined'
);

-- Its worlds and karma

select is(
  pg_temp.names(public.profile(current_setting('t.ada_name'), 2) -> 'popular'),
  array['Holt', 'Tarn'],
  'its most voted listed worlds lead, ties newest first, as many as asked'
);
select is(
  pg_temp.names(public.profile(current_setting('t.ada_name'), 2) -> 'latest'),
  array['Tarn', 'Fen'],
  'its latest are by when each was listed'
);
select is(
  pg_temp.names(public.profile(current_setting('t.bo_name'), 10) -> 'latest'),
  null,
  'a world not listed is left out'
);
select is((public.profile(current_setting('t.ada_name'), 2) ->> 'karma')::integer, 1, 'its karma is the votes on its listed worlds');
select is(
  jsonb_array_length(public.profile(current_setting('t.ada_name'), 10) -> 'latest'),
  3,
  'past the worlds it has, all are shown'
);
select tests.act_as(current_setting('t.bo')::uuid);
select is(
  (public.profile(current_setting('t.ada_name'), 2) #>> '{popular,0,voted}')::boolean,
  true,
  'each card says whether the person asking voted for it'
);

-- What earns its badges

select is((public.profile(current_setting('t.ada_name'), 2) ->> 'listedCount')::integer, 3, 'it counts its listed worlds');
select is((public.profile(current_setting('t.ada_name'), 2) ->> 'bestVotes')::integer, 1, 'and the votes on its most voted');
select is((public.profile(current_setting('t.ada_name'), 2) ->> 'coeditors')::integer, 0, 'and no one has edited with it yet');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role) values
  (current_setting('t.holt')::uuid, current_setting('t.bo')::uuid, 'editor'),
  (current_setting('t.fen')::uuid, current_setting('t.bo')::uuid, 'editor'),
  (current_setting('t.fen')::uuid, tests.create_user('Viewer'), 'viewer');
select is(
  (public.profile(current_setting('t.ada_name'), 2) ->> 'coeditors')::integer,
  1,
  'each person who edits a world with it counts once, and a viewer not at all'
);
-- Regression: co-editors were counted in private worlds too, so a profile told anyone that its
-- account worked with others where no one else could see.
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role) values
  (current_setting('t.moor')::uuid, current_setting('t.ada')::uuid, 'editor'),
  (current_setting('t.moor')::uuid, tests.create_user('Cy'), 'editor');
select is(
  (public.profile(current_setting('t.ada_name'), 2) ->> 'coeditors')::integer,
  1,
  'and only in listed worlds'
);
select tests.act_as(current_setting('t.bo')::uuid);

-- A bio and a website, set by their owner alone

select tests.act_as(current_setting('t.ada')::uuid);
update public.profiles set bio = 'Maps of cold seas.', website = 'https://ada.example/maps' where id = current_setting('t.ada')::uuid;
select is(
  public.profile(current_setting('t.ada_name'), 2) #>> '{bio}',
  'Maps of cold seas.',
  'an owner sets their bio, which the profile shows'
);
select is(
  public.profile(current_setting('t.ada_name'), 2) #>> '{website}',
  'https://ada.example/maps',
  'and their website'
);
select throws_ok(
  $$ update public.profiles set website = 'javascript:alert(1)' where id = current_setting('t.ada')::uuid $$,
  '23514', null,
  'a website is an http or https address'
);
select throws_ok(
  $$ update public.profiles set website = 'https://no-dot' where id = current_setting('t.ada')::uuid $$,
  '23514', null,
  'whose host has a dot in it'
);
select throws_ok(
  $$ update public.profiles set bio = E'two\nlines' where id = current_setting('t.ada')::uuid $$,
  '23514', null,
  'a bio is one line'
);
select throws_ok(
  $$ update public.profiles set bio = repeat('a', private.bio_max_length() + 1) where id = current_setting('t.ada')::uuid $$,
  '23514', null,
  'of a length it is held to'
);
select tests.act_as(current_setting('t.bo')::uuid);
update public.profiles set bio = 'Not Ada.' where id = current_setting('t.ada')::uuid;
select tests.act_as_postgres();
select is(
  (select bio from public.profiles where id = current_setting('t.ada')::uuid),
  'Maps of cold seas.',
  'no one else changes it'
);
select tests.act_as(current_setting('t.bo')::uuid);
select throws_ok(
  $$ select public.admin_clear_profile(current_setting('t.ada')::uuid, 'bio') $$,
  '42501', null,
  'an account clears no one''s bio'
);
select tests.act_as_service_role();
select ok(public.admin_clear_profile(current_setting('t.ada')::uuid, 'bio'), 'staff clear a bio');
select ok(not public.admin_clear_profile(current_setting('t.ada')::uuid, 'bio'), 'and say when there was none');
select is(
  public.admin_account(current_setting('t.ada')::uuid) ->> 'website',
  'https://ada.example/maps',
  'clearing the bio leaves the website, which the admin area shows'
);
select throws_ok(
  $$ select public.admin_clear_profile(current_setting('t.ada')::uuid, 'display_name') $$,
  '23514', null,
  'and nothing but a bio or a website is cleared so'
);
select tests.act_as(current_setting('t.ada')::uuid);
update public.profiles set bio = null, website = null where id = current_setting('t.ada')::uuid;
select is(
  public.profile(current_setting('t.ada_name'), 2) -> 'website',
  'null'::jsonb,
  'and its owner clears them'
);

-- Supporter, and suspension

select is((public.profile(current_setting('t.ada_name'), 2) ->> 'supporter')::boolean, false, 'a free account is no Supporter');
select tests.act_as_postgres();
insert into public.entitlements (user_id, source, tier, reason, granted_by)
values (current_setting('t.ada')::uuid, 'grant', 'supporter', 'a tester', gen_random_uuid());
select is((public.profile(current_setting('t.ada_name'), 2) ->> 'supporter')::boolean, true, 'one holding Supporter now is');
update public.profiles set suspended_at = now() where id = current_setting('t.ada')::uuid;
select tests.act_as_anon();
select is(public.profile(current_setting('t.ada_name'), 2), null, 'a suspended account has no profile');

select * from finish();
rollback;
