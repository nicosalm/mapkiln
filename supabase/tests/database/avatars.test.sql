begin;
select plan(16);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
create function pg_temp.key(p_user text, p_name text) returns text language sql as $$
  select 'avatars/' || p_user || '/' || p_name || '.webp'
$$;
create function pg_temp.photo() returns table (key text, shown boolean) language sql as $$
  select photo_key, photo_shown from public.profiles where id = current_setting('t.ada')::uuid;
$$;

select tests.act_as(current_setting('t.ada')::uuid);
select results_eq('select * from pg_temp.photo()', $$ values (null::text, false) $$, 'an account starts with its identicon');

select public.set_photo(pg_temp.key(current_setting('t.ada'), 'AAAAAAAAAAAAAAAAAAAAAA'));
select results_eq(
  'select * from pg_temp.photo()',
  $$ values (pg_temp.key(current_setting('t.ada'), 'AAAAAAAAAAAAAAAAAAAAAA'), true) $$,
  'a photo uploaded is named and shown at once'
);
select throws_ok(
  $$ select public.set_photo(pg_temp.key(current_setting('t.bo'), 'BBBBBBBBBBBBBBBBBBBBBB')) $$,
  '23514', null,
  'no one names a photo under another account''s prefix'
);
select throws_ok(
  $$ select public.set_photo('https://photos.test/elsewhere.png') $$,
  '23514', null,
  'nor a picture from anywhere else'
);
select throws_ok(
  $$ update public.profiles set photo_key = null where id = current_setting('t.ada')::uuid $$,
  '42501', null,
  'and the photo is changed only through its functions'
);

select public.show_photo(false);
select results_eq(
  'select * from pg_temp.photo()',
  $$ values (pg_temp.key(current_setting('t.ada'), 'AAAAAAAAAAAAAAAAAAAAAA'), false) $$,
  'the identicon shown in its place keeps the photo'
);
select public.show_photo(true);
select is((select shown from pg_temp.photo()), true, 'and the photo is shown again');

-- Others see the photo only while it is shown.
select public.create_world(current_setting('t.world')::uuid, 'Holt');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.world')::uuid, current_setting('t.bo')::uuid, 'viewer');
select tests.act_as(current_setting('t.bo')::uuid);
select is(
  (select photo from public.world_people(current_setting('t.world')::uuid) where user_id = current_setting('t.ada')::uuid),
  pg_temp.key(current_setting('t.ada'), 'AAAAAAAAAAAAAAAAAAAAAA'),
  'the people in a world see the photo a member shows'
);
select tests.act_as(current_setting('t.ada')::uuid);
select public.show_photo(false);
select tests.act_as(current_setting('t.bo')::uuid);
select is(
  (select photo from public.world_people(current_setting('t.world')::uuid) where user_id = current_setting('t.ada')::uuid),
  null,
  'and none once the identicon is shown in its place'
);

select tests.act_as(current_setting('t.ada')::uuid);
select public.remove_photo();
select results_eq('select * from pg_temp.photo()', $$ values (null::text, false) $$, 'a photo removed leaves the identicon');
select public.show_photo(true);
select is((select shown from pg_temp.photo()), false, 'with no photo left to show');

-- Changes counted by the day, as names are: the first photo was one of five.
select public.set_photo(pg_temp.key(current_setting('t.ada'), 'CCCCCCCCCCCCCCCCCCCCCC'));
select public.set_photo(pg_temp.key(current_setting('t.ada'), 'DDDDDDDDDDDDDDDDDDDDDD'));
select public.set_photo(pg_temp.key(current_setting('t.ada'), 'EEEEEEEEEEEEEEEEEEEEEE'));
select public.set_photo(pg_temp.key(current_setting('t.ada'), 'GGGGGGGGGGGGGGGGGGGGGG'));
select is(
  tests.hint_of($$ select public.set_photo(pg_temp.key(current_setting('t.ada'), 'FFFFFFFFFFFFFFFFFFFFFF')) $$),
  'photoChanges',
  'a sixth photo in a day is refused, naming its limit'
);
select is(
  (select key from pg_temp.photo()),
  pg_temp.key(current_setting('t.ada'), 'GGGGGGGGGGGGGGGGGGGGGG'),
  'and the photo before it stands'
);

select throws_ok($$ select public.admin_remove_photo(current_setting('t.ada')::uuid) $$, '42501', null, 'an account takes down no photo');
select tests.act_as_service_role();
select ok(public.admin_remove_photo(current_setting('t.ada')::uuid), 'staff take a photo down');
select ok(not public.admin_remove_photo(current_setting('t.ada')::uuid), 'and say when there was none');

select * from finish();
rollback;
