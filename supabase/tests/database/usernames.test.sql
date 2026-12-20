begin;
select plan(24);

-- Names unique to this run, so a database full of other tests' accounts never holds them: short
-- enough that the longest made of it, cy_coder_ and the tag, fits a username.
select set_config('t.tag', left(replace(gen_random_uuid()::text, '-', ''), 6), true);
select set_config('t.handle', 'ada_' || current_setting('t.tag'), true);

-- Given at sign-up

select set_config('t.ada', tests.create_user('Ada ' || current_setting('t.tag'))::text, true);
select is(
  (select username from public.profiles where id = current_setting('t.ada')::uuid),
  current_setting('t.handle'),
  'an account is given its name as a username reads it'
);
select set_config('t.twin', tests.create_user('ADA ' || current_setting('t.tag'))::text, true);
select is(
  (select username from public.profiles where id = current_setting('t.twin')::uuid),
  current_setting('t.handle') || '2',
  'numbered where that is taken'
);
select is(
  (select display_name::text from public.profiles where id = current_setting('t.twin')::uuid),
  'ADA ' || current_setting('t.tag'),
  'while the display name may repeat'
);

select set_config('t.coder', gen_random_uuid()::text, true);
insert into auth.users (id, email, aud, role, raw_user_meta_data)
values (
  current_setting('t.coder')::uuid, current_setting('t.coder') || '@test.invalid', 'authenticated', 'authenticated',
  jsonb_build_object('full_name', 'Cy Lane', 'user_name', 'Cy-Coder.' || current_setting('t.tag'))
);
select is(
  (select username from public.profiles where id = current_setting('t.coder')::uuid),
  'cy_coder_' || current_setting('t.tag'),
  'a provider''s own username is taken before the name, as a username reads it'
);

select set_config('t.plain', tests.create_user()::text, true);
-- Regression: an account signed up by email took its address before the @ as its username,
-- which its public profile then showed to anyone.
select matches(
  (select username from public.profiles where id = current_setting('t.plain')::uuid),
  '^mapmaker[0-9]*$',
  'an account with no name from its provider is given a plain username, never its email'
);

select set_config('t.ivan', gen_random_uuid()::text, true);
insert into auth.users (id, email, aud, role, raw_user_meta_data)
values (
  current_setting('t.ivan')::uuid, 'ivan_' || current_setting('t.tag') || '@test.invalid', 'authenticated', 'authenticated',
  jsonb_build_object('full_name', 'Иван Петров')
);
select matches(
  (select username from public.profiles where id = current_setting('t.ivan')::uuid),
  '^mapmaker[0-9]*$',
  'a name that reads as nothing gives way to a plain username'
);

select set_config('t.staff', tests.create_user('MapKiln Staff')::text, true);
select matches(
  (select username from public.profiles where id = current_setting('t.staff')::uuid),
  '^mapmaker[0-9]*$',
  'as does a name using a reserved word'
);
select matches(
  private.free_username('MapKiln', '李雷'),
  '^mapmaker[0-9]*$',
  'and with nothing that reads as one, a plain username is given'
);

select is(
  private.username_from('  Zoë  O''Brien-Ru  '),
  'zoe_o_brien_ru',
  'accents dropped, each run of anything else one underscore, none at the ends'
);

-- Changed by its account

select tests.act_as(current_setting('t.ada')::uuid);
select lives_ok(
  $$ update public.profiles set username = 'new_' || current_setting('t.tag') where id = current_setting('t.ada')::uuid $$,
  'an account changes its username'
);
select throws_ok(
  $$ update public.profiles set username = current_setting('t.handle') || '2' where id = current_setting('t.ada')::uuid $$,
  '23505', null,
  'not to one another account has'
);
select throws_ok(
  $$ update public.profiles set username = 'Ada_' || current_setting('t.tag') where id = current_setting('t.ada')::uuid $$,
  '23514', null,
  'nor to one with capitals'
);
select throws_ok(
  $$ update public.profiles set username = 'ab' where id = current_setting('t.ada')::uuid $$,
  '23514', null,
  'nor to one too short'
);
select is(
  tests.hint_of($$ update public.profiles set username = 'mapkiln_' || current_setting('t.tag') where id = current_setting('t.ada')::uuid $$),
  'reserved',
  'nor to one using a reserved word, said to be reserved'
);
select is(
  tests.hint_of($$ update public.profiles set username = 'support' where id = current_setting('t.ada')::uuid $$),
  'reserved',
  'nor to a word kept for the product'
);
update public.profiles set username = 'taken_over' where id = current_setting('t.twin')::uuid;
select tests.act_as_postgres();
select is(
  (select username from public.profiles where id = current_setting('t.twin')::uuid),
  current_setting('t.handle') || '2',
  'nor changes another account''s'
);

-- How often names change

select tests.act_as(current_setting('t.twin')::uuid);
select lives_ok(
  $$ update public.profiles set username = username, display_name = display_name where id = current_setting('t.twin')::uuid $$,
  'writing the names it has is no change'
);
select lives_ok(
  $$ do $do$ begin
    for change in 1 .. private.name_changes_per_day() loop
      update public.profiles set username = 'twin_' || change || '_' || current_setting('t.tag') where id = current_setting('t.twin')::uuid;
    end loop;
  end $do$ $$,
  'names change as often as a day allows'
);
select is(
  tests.hint_of($$ update public.profiles set display_name = 'Twin again' where id = current_setting('t.twin')::uuid $$),
  'nameChanges',
  'and the display name with them, refused once more, the refusal naming the limit'
);

select tests.act_as_postgres();
update private.rate_counts set window_start = window_start - interval '1 day'
where user_id = current_setting('t.twin')::uuid and kind = 'nameChanges';
select tests.act_as(current_setting('t.twin')::uuid);
select lives_ok(
  $$ update public.profiles set display_name = 'Twin again' where id = current_setting('t.twin')::uuid $$,
  'a day later they may change again'
);

-- Seen by the people in a world

select tests.act_as(current_setting('t.ada')::uuid);
select set_config('t.world', gen_random_uuid()::text, true);
select public.create_world(current_setting('t.world')::uuid, 'Holt');
select is(
  (select username from public.world_people(current_setting('t.world')::uuid)),
  'new_' || current_setting('t.tag'),
  'the people in a world are each given with their username'
);

select tests.act_as(current_setting('t.twin')::uuid);
select throws_ok(
  $$ select * from public.world_people(current_setting('t.world')::uuid) $$,
  '42501', null,
  'to them alone'
);

-- Found by staff

select tests.act_as_service_role();
select is(
  (public.admin_accounts('@new_' || current_setting('t.tag'), 10, 0) -> 'items' -> 0 ->> 'id')::uuid,
  current_setting('t.ada')::uuid,
  'the admin area finds an account by its username, written with its @'
);
select is(
  public.admin_account(current_setting('t.ada')::uuid) ->> 'username',
  'new_' || current_setting('t.tag'),
  'and shows it'
);

select * from finish();
rollback;
