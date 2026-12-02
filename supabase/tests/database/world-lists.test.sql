begin;
select plan(7);

select set_config('t.owner', tests.create_user('Owner Name')::text, true);
select set_config('t.editor', tests.create_user('Editor')::text, true);
select set_config('t.stranger', tests.create_user('Stranger')::text, true);
select set_config('t.shared', gen_random_uuid()::text, true);
select set_config('t.own', gen_random_uuid()::text, true);

select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.shared')::uuid, 'Shared');
select tests.act_as(current_setting('t.editor')::uuid);
select public.create_world(current_setting('t.own')::uuid, 'Mine');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.shared')::uuid, current_setting('t.editor')::uuid, 'editor');

select tests.act_as(current_setting('t.editor')::uuid);
select results_eq(
  $$ select id, role, owner_name from public.my_worlds()
     where id in (current_setting('t.shared')::uuid, current_setting('t.own')::uuid) order by name $$,
  $$ values (current_setting('t.own')::uuid, 'owner'::public.world_role, 'Editor'),
            (current_setting('t.shared')::uuid, 'editor'::public.world_role, 'Owner Name') $$,
  'a person lists their own worlds and those shared with them, with their role and the owner''s name'
);

select tests.act_as(current_setting('t.stranger')::uuid);
select is_empty(
  $$ select 1 from public.my_worlds() where id in (current_setting('t.shared')::uuid, current_setting('t.own')::uuid) $$,
  'no one lists a world they have no role in'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.trash_world(current_setting('t.shared')::uuid);
select isnt(
  (select deleted_at from public.my_worlds() where id = current_setting('t.shared')::uuid),
  null,
  'the owner lists a world in the trash, marked as such'
);

select tests.act_as(current_setting('t.editor')::uuid);
select is_empty(
  $$ select 1 from public.my_worlds() where id = current_setting('t.shared')::uuid $$,
  'the others do not list it while it is in the trash'
);

select ok(
  not has_function_privilege('anon', 'public.my_worlds()', 'execute'),
  'someone signed out lists nothing'
);

select is(
  (select count(*)::int from public.my_worlds() where id = current_setting('t.own')::uuid),
  1,
  'each world is listed once'
);

select results_eq(
  $$ select visibility, member_count from public.my_worlds() where id = current_setting('t.own')::uuid $$,
  $$ values ('private', 1) $$,
  'with how it is shared and how many are in it'
);

select * from finish();
rollback;
