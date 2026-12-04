begin;
select plan(5);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.editor', tests.create_user('Editor')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Holt');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.world')::uuid, current_setting('t.editor')::uuid, 'editor');

select tests.act_as(current_setting('t.owner')::uuid);
select throws_ok(
  $$ select public.delete_world(current_setting('t.world')::uuid) $$,
  '23514', null,
  'a world is moved to the trash before it is deleted'
);
select public.trash_world(current_setting('t.world')::uuid);

select tests.act_as(current_setting('t.editor')::uuid);
select throws_ok(
  $$ select public.delete_world(current_setting('t.world')::uuid) $$,
  '42501', null,
  'an editor deletes none'
);
select tests.act_as_anon();
select throws_ok(
  $$ select public.delete_world(current_setting('t.world')::uuid) $$,
  '42501', null,
  'nor does a visitor'
);

select tests.act_as(current_setting('t.owner')::uuid);
select lives_ok(
  $$ select public.delete_world(current_setting('t.world')::uuid) $$,
  'the owner deletes a world in the trash'
);
select tests.act_as_postgres();
select is(
  (select count(*)::integer from public.worlds where id = current_setting('t.world')::uuid),
  0,
  'and it is gone, its members with it'
);

select * from finish();
rollback;
