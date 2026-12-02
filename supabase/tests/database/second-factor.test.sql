begin;
select plan(13);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Aldmere');
select set_config('t.link', (select token from public.invite_links(current_setting('t.world')::uuid) where role = 'viewer'), true);
select tests.act_as_postgres();
select tests.add_second_factor(current_setting('t.owner')::uuid);

select tests.act_as_at(current_setting('t.owner')::uuid, 'aal1');
select is_empty(
  $$ select 1 from public.my_worlds() where id = current_setting('t.world')::uuid $$,
  'an account with two-factor sees none of its worlds before its second factor'
);
select is_empty(
  $$ select 1 from public.worlds where id = current_setting('t.world')::uuid $$,
  'nor reads them through the access rules'
);
select throws_ok(
  $$ select public.create_world(gen_random_uuid(), 'Another') $$,
  '42501', null,
  'nor makes one'
);

select tests.act_as_at(current_setting('t.owner')::uuid, 'aal2');
select isnt_empty(
  $$ select 1 from public.my_worlds() where id = current_setting('t.world')::uuid $$,
  'after its second factor it sees them'
);
select lives_ok(
  $$ select public.create_world(gen_random_uuid(), 'Another') $$,
  'and makes them'
);

select set_config('t.joiner', tests.create_user('Joiner')::text, true);
select tests.act_as_postgres();
select tests.add_second_factor(current_setting('t.joiner')::uuid);
select tests.act_as_at(current_setting('t.joiner')::uuid, 'aal1');
select throws_ok(
  $$ select public.accept_invite(current_setting('t.link')) $$,
  '42501', null,
  'joining by a link waits for the second factor too'
);

-- What is the account's own waits too: its profile, its avatar, and its place in others' worlds.
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.world')::uuid, current_setting('t.joiner')::uuid, 'viewer');
select tests.act_as_at(current_setting('t.joiner')::uuid, 'aal1');
select is_empty(
  $$ select 1 from public.profiles where id = current_setting('t.joiner')::uuid $$,
  'before its second factor an account reads nothing of its profile'
);
select is_empty(
  $$ update public.profiles set display_name = 'Taken over' where id = current_setting('t.joiner')::uuid returning 1 $$,
  'nor changes its name'
);
select throws_ok(
  $$ select public.choose_avatar('initials') $$,
  '42501', null,
  'nor chooses its avatar'
);
select throws_ok(
  $$ select public.remove_member(current_setting('t.world')::uuid, current_setting('t.joiner')::uuid) $$,
  '42501', null,
  'nor leaves a world it is in'
);
select tests.act_as_at(current_setting('t.joiner')::uuid, 'aal2');
select isnt_empty(
  $$ update public.profiles set display_name = 'Joiner still' where id = current_setting('t.joiner')::uuid returning 1 $$,
  'after it, the profile is its own again'
);
select lives_ok(
  $$ select public.remove_member(current_setting('t.world')::uuid, current_setting('t.joiner')::uuid) $$,
  'and it may leave'
);

select set_config('t.plain', tests.create_user('Plain')::text, true);
select tests.act_as_at(current_setting('t.plain')::uuid, 'aal1');
select lives_ok(
  $$ select public.create_world(gen_random_uuid(), 'Plain world') $$,
  'an account without two-factor needs none'
);

select * from finish();
rollback;
