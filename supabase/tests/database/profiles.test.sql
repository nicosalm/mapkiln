begin;
select plan(9);

select set_config('t.ada', tests.create_user('  Ada Lovelace  ')::text, true);
select set_config('t.bo', tests.create_user()::text, true);
select set_config('t.long', tests.create_user(repeat('x', 80))::text, true);

select is(
  (select display_name from public.profiles where id = current_setting('t.ada')::uuid),
  'Ada Lovelace',
  'a profile is made with the provider''s name, trimmed'
);
select is(
  (select display_name::text from public.profiles where id = current_setting('t.bo')::uuid),
  current_setting('t.bo'),
  'an account with no name from its provider starts with its email before the @'
);
select is(
  (select char_length(display_name) from public.profiles where id = current_setting('t.long')::uuid),
  private.display_name_max_length(),
  'a provider''s long name is cut to the column''s length'
);

select tests.act_as(current_setting('t.ada')::uuid);

select results_eq(
  $$ select id from public.profiles where id in (current_setting('t.ada')::uuid, current_setting('t.bo')::uuid) $$,
  $$ values (current_setting('t.ada')::uuid) $$,
  'a person reads their own profile and no other'
);

update public.profiles set display_name = 'Ada' where id = current_setting('t.ada')::uuid;
select is(
  (select display_name from public.profiles where id = current_setting('t.ada')::uuid),
  'Ada',
  'a person renames themselves'
);

select throws_ok(
  $$ update public.profiles set photo_key = 'avatars/' || current_setting('t.ada') || '/AAAAAAAAAAAAAAAAAAAAAA.webp' where id = current_setting('t.ada')::uuid $$,
  '42501', null,
  'a person cannot write their photo''s key'
);

update public.profiles set display_name = 'Taken over' where id = current_setting('t.bo')::uuid;
select tests.act_as_postgres();
select is(
  (select display_name::text from public.profiles where id = current_setting('t.bo')::uuid),
  current_setting('t.bo'),
  'a person cannot rename someone else'
);

select tests.act_as(current_setting('t.ada')::uuid);
select throws_ok(
  $$ update public.profiles set display_name = '' where id = current_setting('t.ada')::uuid $$,
  '23514', null,
  'a display name is never empty'
);

select tests.act_as_anon();
select throws_ok(
  $$ select * from public.profiles $$,
  '42501', null,
  'someone signed out reads no profiles'
);

select * from finish();
rollback;
