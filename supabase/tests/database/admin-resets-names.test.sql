begin;
select plan(7);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.ada_name', (select username from public.profiles where id = current_setting('t.ada')::uuid), true);
select tests.act_as(current_setting('t.ada')::uuid);
update public.profiles set display_name = 'Ada Lane' where id = current_setting('t.ada')::uuid;

select throws_ok(
  $$ select public.admin_clear_profile(current_setting('t.ada')::uuid, 'username') $$,
  '42501', null,
  'an account resets no one''s username'
);

select tests.act_as_service_role();
select ok(public.admin_clear_profile(current_setting('t.ada')::uuid, 'display_name'), 'staff reset a display name');
select ok(
  not public.admin_clear_profile(current_setting('t.ada')::uuid, 'display_name'),
  'and say when it was the default already'
);
select ok(public.admin_clear_profile(current_setting('t.ada')::uuid, 'username'), 'staff reset a username');

select tests.act_as_postgres();
select is(
  (select display_name::text from public.profiles where id = current_setting('t.ada')::uuid),
  private.default_display_name(),
  'the display name goes back to the default'
);
select isnt(
  (select username::text from public.profiles where id = current_setting('t.ada')::uuid),
  current_setting('t.ada_name'),
  'and the username to a new one, so the profile moves'
);
select is(
  (select count from private.rate_counts where user_id = current_setting('t.ada')::uuid and kind = 'nameChanges'),
  1,
  'only the owner''s own change counts toward their day'
);

select * from finish();
rollback;
