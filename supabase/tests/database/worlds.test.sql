begin;
select plan(28);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.editor', tests.create_user('Editor')::text, true);
select set_config('t.viewer', tests.create_user('Viewer')::text, true);
select set_config('t.stranger', tests.create_user('Stranger')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);

-- Making and claiming

select tests.act_as(current_setting('t.owner')::uuid);
select lives_ok(
  $$ select public.create_world(current_setting('t.world')::uuid, '  Aldmere  ') $$,
  'a signed-in person makes a world under the id their browser gave it'
);
select is(
  (select name from public.worlds where id = current_setting('t.world')::uuid),
  'Aldmere',
  'the world''s name is trimmed'
);
select results_eq(
  $$ select user_id, role from public.world_members where world_id = current_setting('t.world')::uuid $$,
  $$ values (current_setting('t.owner')::uuid, 'owner'::public.world_role) $$,
  'its maker is its one member, as owner'
);
select lives_ok(
  $$ select public.create_world(current_setting('t.world')::uuid, 'Aldmere again') $$,
  'claiming a world again changes nothing and does not fail'
);
select is(
  (select name from public.worlds where id = current_setting('t.world')::uuid),
  'Aldmere',
  'a repeated claim keeps the world as it was'
);

select tests.act_as(current_setting('t.stranger')::uuid);
select throws_ok(
  $$ select public.create_world(current_setting('t.world')::uuid, 'Mine now') $$,
  '23505', null,
  'no one claims a world another person owns'
);
select is_empty(
  $$ select 1 from public.worlds where id = current_setting('t.world')::uuid $$,
  'a stranger does not see the world'
);
select is_empty(
  $$ select 1 from public.world_members where world_id = current_setting('t.world')::uuid $$,
  'a stranger does not see who is in it'
);

-- Asked of the privilege, not by a call: in a superuser session that has switched role, a call
-- refused for want of EXECUTE crashes the Postgres image (17.6.1.106). Through the Data API the
-- same call is refused cleanly.
select ok(
  not has_function_privilege('anon', 'public.create_world(uuid, text)', 'execute')
    and not has_function_privilege('anon', 'public.trash_world(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.restore_world(uuid)', 'execute'),
  'someone signed out cannot make, trash or restore a world'
);
select ok(
  not has_function_privilege('authenticated', 'private.create_profile()', 'execute'),
  'no one calls the profile trigger''s function'
);

select tests.act_as(current_setting('t.owner')::uuid);
select throws_ok(
  $$ insert into public.worlds (id, owner_id, name) values (gen_random_uuid(), current_setting('t.owner')::uuid, 'Direct') $$,
  '42501', null,
  'worlds are made only through create_world'
);
select throws_ok(
  $$ insert into public.world_members (world_id, user_id, role) values (current_setting('t.world')::uuid, current_setting('t.stranger')::uuid, 'editor') $$,
  '42501', null,
  'members are not added by writing the table'
);
select throws_ok(
  $$ delete from public.worlds where id = current_setting('t.world')::uuid $$,
  '42501', null,
  'worlds are not deleted by writing the table'
);

-- Roles

select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role) values
  (current_setting('t.world')::uuid, current_setting('t.editor')::uuid, 'editor'),
  (current_setting('t.world')::uuid, current_setting('t.viewer')::uuid, 'viewer');
select throws_ok(
  $$ insert into public.world_members (world_id, user_id, role) values (current_setting('t.world')::uuid, current_setting('t.stranger')::uuid, 'owner') $$,
  '23505', null,
  'a world has one owner'
);
update public.worlds set updated_at = now() - interval '1 day' where id = current_setting('t.world')::uuid;

select tests.act_as(current_setting('t.editor')::uuid);
update public.worlds set name = 'Aldmere Isles', description = 'Two kingdoms' where id = current_setting('t.world')::uuid;
select results_eq(
  $$ select name::text, description::text, updated_at > now() - interval '1 hour' from public.worlds where id = current_setting('t.world')::uuid $$,
  $$ values ('Aldmere Isles', 'Two kingdoms', true) $$,
  'an editor renames and describes the world, and that counts as a change'
);
select throws_ok(
  $$ update public.worlds set visibility = 'link' where id = current_setting('t.world')::uuid $$,
  '42501', null,
  'an editor cannot change who sees the world'
);
select throws_ok(
  $$ update public.worlds set owner_id = current_setting('t.editor')::uuid where id = current_setting('t.world')::uuid $$,
  '42501', null,
  'no one takes a world by writing its owner'
);
select throws_ok(
  $$ select public.trash_world(current_setting('t.world')::uuid) $$,
  '42501', null,
  'an editor cannot move the world to the trash'
);
select is(
  (select count(*)::int from public.world_members where world_id = current_setting('t.world')::uuid),
  3,
  'an editor sees everyone in the world'
);

select tests.act_as(current_setting('t.viewer')::uuid);
update public.worlds set name = 'Viewer was here' where id = current_setting('t.world')::uuid;
select is(
  (select name from public.worlds where id = current_setting('t.world')::uuid),
  'Aldmere Isles',
  'a viewer sees the world and cannot rename it'
);

-- The trash

select tests.act_as(current_setting('t.owner')::uuid);
select lives_ok(
  $$ select public.trash_world(current_setting('t.world')::uuid) $$,
  'the owner moves the world to the trash'
);
select isnt(
  (select deleted_at from public.worlds where id = current_setting('t.world')::uuid),
  null,
  'the owner still sees it, in the trash'
);

select tests.act_as(current_setting('t.editor')::uuid);
select is_empty(
  $$ select 1 from public.worlds where id = current_setting('t.world')::uuid $$,
  'a world in the trash is hidden from its other members'
);
select is_empty(
  $$ select 1 from public.world_members where world_id = current_setting('t.world')::uuid $$,
  'and so is who is in it'
);
update public.worlds set name = 'From the trash' where id = current_setting('t.world')::uuid;

select tests.act_as(current_setting('t.owner')::uuid);
select throws_ok(
  $$ select public.restore_world(gen_random_uuid()) $$,
  '42501', null,
  'no one restores a world they do not own'
);
select lives_ok(
  $$ select public.restore_world(current_setting('t.world')::uuid) $$,
  'the owner restores the world'
);
select is(
  (select name from public.worlds where id = current_setting('t.world')::uuid),
  'Aldmere Isles',
  'an editor could not rename it while it was in the trash'
);

select tests.act_as(current_setting('t.editor')::uuid);
select isnt_empty(
  $$ select 1 from public.worlds where id = current_setting('t.world')::uuid and deleted_at is null $$,
  'a restored world is back for its members'
);

select * from finish();
rollback;
