begin;
select plan(35);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select tests.age_account(current_setting('t.ada')::uuid);
select set_config('t.ada_username', (select username from public.profiles where id = current_setting('t.ada')::uuid), true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select tests.age_account(current_setting('t.bo')::uuid);
select set_config('t.cy', tests.create_user('Cy')::text, true);
select tests.age_account(current_setting('t.cy')::uuid);
select set_config('t.di', tests.create_user('Di')::text, true);
select tests.age_account(current_setting('t.di')::uuid);
select set_config('t.holt', gen_random_uuid()::text, true);
select set_config('t.fen', gen_random_uuid()::text, true);
select set_config('t.tarn', gen_random_uuid()::text, true);
select set_config('t.moor', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');
select public.create_world(current_setting('t.fen')::uuid, 'Fen');
select public.create_world(current_setting('t.tarn')::uuid, 'Tarn');
select tests.act_as(current_setting('t.di')::uuid);
select public.create_world(current_setting('t.moor')::uuid, 'Moor');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.holt')::uuid, current_setting('t.cy')::uuid, 'editor');

-- Where a card stands in the whole gallery, read page by page, for a gallery full of others' worlds.
create function pg_temp.ranked(p_order text, p_ids uuid[])
returns uuid[]
language sql
as $$
  select array_agg(g.id order by o.start, g.n)
  from generate_series(0, 6000, 60) as o(start),
       lateral public.gallery(p_order, 60, o.start)
         with ordinality as g(id, name, description, listed_at, votes, owner_id, owner_name, owner_photo, voted, member, card_drawn_at, owner_username, n)
  where g.id = any(p_ids);
$$;
-- Listing

select tests.act_as(current_setting('t.ada')::uuid);
select is(
  public.set_visibility(current_setting('t.holt')::uuid, 'listed'),
  null,
  'a listed world has no link to copy: its own address opens it'
);
select tests.act_as_postgres();
select isnt(
  (select listed_at from public.worlds where id = current_setting('t.holt')::uuid),
  null,
  'listing a world notes when'
);
update public.worlds set listed_at = now() - interval '1 day' where id = current_setting('t.holt')::uuid;
select tests.act_as(current_setting('t.ada')::uuid);
select public.set_visibility(current_setting('t.holt')::uuid, 'private');
select public.set_visibility(current_setting('t.holt')::uuid, 'listed');
select tests.act_as_postgres();
select is(
  (select listed_at from public.worlds where id = current_setting('t.holt')::uuid),
  now() - interval '1 day',
  'listing it again keeps when it was first listed, so Hot is not bumped'
);
select tests.act_as(current_setting('t.ada')::uuid);
select public.set_visibility(current_setting('t.fen')::uuid, 'link');
select throws_ok(
  $$ update public.worlds set listed_at = now(), vote_count = 99 where id = current_setting('t.holt')::uuid $$,
  '42501', null,
  'its owner writes neither when it was listed nor its votes'
);

-- Seen and opened by anyone

select tests.act_as_anon();
select is(
  (select owner_name from public.gallery_card(current_setting('t.holt')::uuid)),
  'Ada',
  'anyone sees a listed world in the gallery, with its owner''s name'
);
select is(
  (select owner_username from public.gallery_card(current_setting('t.holt')::uuid)),
  current_setting('t.ada_username'),
  'and username, which their profile is at'
);
select is_empty(
  $$ select 1 from public.gallery_card(current_setting('t.fen')::uuid) $$,
  'a world shared by its link alone is not in it'
);
select results_eq(
  $$ select id from public.public_world(current_setting('t.holt')) $$,
  $$ values (current_setting('t.holt')::uuid) $$,
  'a listed world opens to view by its own id'
);
select is_empty(
  $$ select 1 from public.public_world(current_setting('t.fen')) $$,
  'a world shared by link does not, nor one private'
);
select throws_ok(
  $$ select * from public.gallery('top', 10, 0) $$,
  '23514', null,
  'the gallery is ordered Latest or Popular'
);

-- Votes

select throws_ok(
  $$ select public.vote_for_world(current_setting('t.holt')::uuid, true) $$,
  '42501', null,
  'no one votes without signing in'
);
select tests.act_as(current_setting('t.cy')::uuid);
select throws_ok(
  $$ select public.vote_for_world(current_setting('t.holt')::uuid, true) $$,
  '42501', null,
  'no one votes for a world they are in'
);
select is(
  (select member from public.gallery_card(current_setting('t.holt')::uuid)),
  true,
  'and its card says they are in it'
);
select tests.act_as(current_setting('t.bo')::uuid);
select is(public.vote_for_world(current_setting('t.holt')::uuid, true), 1, 'anyone else signed in votes for it');
select is(public.vote_for_world(current_setting('t.holt')::uuid, true), 1, 'once');
select is(
  (select voted from public.gallery_card(current_setting('t.holt')::uuid)),
  true,
  'and its card says they voted'
);
select is(public.vote_for_world(current_setting('t.holt')::uuid, false), 0, 'a vote taken back counts no longer');
select throws_ok(
  $$ select public.vote_for_world(current_setting('t.fen')::uuid, true) $$,
  'P0002', null,
  'no one votes for a world not in the gallery'
);
select throws_ok(
  $$ select * from public.world_votes $$,
  '42501', null,
  'nor reads who voted'
);
select tests.act_as_postgres();
select tests.add_second_factor(current_setting('t.bo')::uuid);
select tests.act_as_at(current_setting('t.bo')::uuid, 'aal1');
select throws_ok(
  $$ select public.vote_for_world(current_setting('t.holt')::uuid, true) $$,
  '42501', null,
  'an account with two-factor votes only after its second factor'
);

select tests.act_as_postgres();
select setseed(0.25);
do $$
declare
  voters uuid[] := array(select tests.create_user() from generate_series(1, 8));
begin
  perform tests.age_account(v) from unnest(voters) as v;
  for i in 1..80 loop
    perform set_config(
      'request.jwt.claims',
      jsonb_build_object('sub', voters[1 + floor(random() * 8)::integer], 'role', 'authenticated')::text,
      true
    );
    perform public.vote_for_world(current_setting('t.holt')::uuid, random() < 0.6);
  end loop;
end;
$$;
select is(
  (select vote_count from public.worlds where id = current_setting('t.holt')::uuid),
  (select count(*)::integer from public.world_votes where world_id = current_setting('t.holt')::uuid),
  'the count kept is the votes cast, after any run of votes given and taken back'
);

-- Latest and Popular

select tests.act_as(current_setting('t.ada')::uuid);
select public.set_visibility(current_setting('t.fen')::uuid, 'listed');
select public.set_visibility(current_setting('t.tarn')::uuid, 'listed');
select tests.act_as_postgres();
delete from public.world_votes where world_id = current_setting('t.holt')::uuid;
insert into public.world_votes (world_id, user_id)
select w.id, tests.create_user()
from (values (current_setting('t.holt')::uuid, 3), (current_setting('t.fen')::uuid, 1), (current_setting('t.tarn')::uuid, 2)) as w(id, votes),
     generate_series(1, w.votes);
update public.worlds w set listed_at = now() - a.age
from (values (current_setting('t.holt')::uuid, interval '2 seconds'),
             (current_setting('t.fen')::uuid, interval '1 second'),
             (current_setting('t.tarn')::uuid, interval '10 hours')) as a(id, age)
where w.id = a.id;
select is(
  pg_temp.ranked('latest', array[current_setting('t.holt'), current_setting('t.fen'), current_setting('t.tarn')]::uuid[]),
  array[current_setting('t.fen'), current_setting('t.holt'), current_setting('t.tarn')]::uuid[],
  'Latest ranks by when each was listed'
);
select is(
  pg_temp.ranked('score', array[current_setting('t.holt'), current_setting('t.fen'), current_setting('t.tarn')]::uuid[]),
  array[current_setting('t.holt'), current_setting('t.tarn'), current_setting('t.fen')]::uuid[],
  'Popular ranks by votes, whatever their age'
);

-- Karma

select tests.act_as(current_setting('t.ada')::uuid);
select is(public.my_karma(), 6, 'an owner''s karma is the votes on the worlds they list');
select public.set_visibility(current_setting('t.tarn')::uuid, 'link');
select is(public.my_karma(), 4, 'it drops when one is unlisted');
select public.trash_world(current_setting('t.holt')::uuid);
select is(public.my_karma(), 1, 'or moved to the trash');
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.gallery_card(current_setting('t.holt')::uuid) $$,
  'which takes the world out of the gallery'
);
select tests.act_as_service_role();
select public.admin_transfer_world(current_setting('t.fen')::uuid, current_setting('t.di')::uuid);
select tests.act_as(current_setting('t.ada')::uuid);
select is(public.my_karma(), 0, 'karma goes with a world given to another owner');
select tests.act_as(current_setting('t.di')::uuid);
select is(public.my_karma(), 1, 'to its new owner');

-- Suspended

select public.set_visibility(current_setting('t.moor')::uuid, 'listed');
select tests.act_as_service_role();
select public.admin_mark_suspended(current_setting('t.di')::uuid, true);
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.gallery_card(current_setting('t.moor')::uuid) $$,
  'a suspended owner''s worlds leave the gallery'
);
select is_empty(
  $$ select 1 from public.public_world(current_setting('t.moor')) $$,
  'and no longer open by their id'
);

-- Regression: Postgres could not look into the function the gallery's rows come from, and built
-- every listed world for four cards. It cannot where the function has a setting of its own, or is
-- given the caller as a query.
reset role;
select is(
  (select proconfig is null and not prosecdef from pg_proc
   where oid = 'private.gallery_rows(uuid)'::regprocedure),
  true,
  'the gallery''s rows are worked into the query that asks for them'
);
select is_empty(
  $$ select oid::regprocedure from pg_proc where prosrc like '%gallery_rows((select%' $$,
  'and no one asks for them in a way that prevents it'
);
select has_index('public', 'worlds', 'worlds_listed_latest_idx', 'an index gives the latest');
select has_index('public', 'worlds', 'worlds_listed_score_idx', 'and another the most voted for');

select * from finish();
rollback;
