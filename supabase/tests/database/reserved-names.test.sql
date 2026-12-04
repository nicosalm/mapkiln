begin;
select plan(6);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.posing', tests.create_user('MapKiln Support')::text, true);

select tests.act_as(current_setting('t.ada')::uuid);
select is(
  tests.hint_of($$ update public.profiles set display_name = 'MapKiln Staff' where id = current_setting('t.ada')::uuid $$),
  'reserved',
  'a name using a reserved word is refused, and said to be reserved'
);
select is(
  tests.hint_of($$ update public.profiles set display_name = 'ADM1N' where id = current_setting('t.ada')::uuid $$),
  'reserved',
  'with digits read as the letters they pass for'
);
select is(
  tests.hint_of($$ update public.profiles set display_name = 'Mod Erator' where id = current_setting('t.ada')::uuid $$),
  'reserved',
  'and two words run together read as one'
);
select lives_ok(
  $$ update public.profiles set display_name = 'Staffan Larsson' where id = current_setting('t.ada')::uuid $$,
  'a name that only begins like one is kept'
);
select is(
  (select display_name::text from public.profiles where id = current_setting('t.ada')::uuid),
  'Staffan Larsson',
  'as written'
);

select tests.act_as_postgres();
select is(
  (select display_name::text from public.profiles where id = current_setting('t.posing')::uuid),
  null,
  'a sign-in provider''s name using one is left out'
);

select * from finish();
rollback;
