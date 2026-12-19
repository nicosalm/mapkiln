begin;
select plan(3);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.editor', tests.create_user('Editor')::text, true);
select set_config('t.former', tests.create_user('Former')::text, true);
select set_config('t.stranger', tests.create_user('Stranger')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Holt');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.world')::uuid, current_setting('t.editor')::uuid, 'editor');
-- A version kept by someone who has since left the world, and one the room kept.
insert into public.world_versions (id, world_id, kind, name, doc_bytes, schema_version, created_by) values
  (gen_random_uuid(), current_setting('t.world')::uuid, 'named', 'Before the war', 900, 4, current_setting('t.former')::uuid),
  (gen_random_uuid(), current_setting('t.world')::uuid, 'daily', null, 900, 4, null);

select tests.act_as(current_setting('t.editor')::uuid);
select set_eq(
  $$ select user_id from public.world_marks(current_setting('t.world')::uuid) $$,
  $$ values (current_setting('t.owner')::uuid), (current_setting('t.editor')::uuid), (current_setting('t.former')::uuid) $$,
  'someone in a world reads its members and whoever kept a version'
);

select tests.act_as(current_setting('t.stranger')::uuid);
select throws_ok(
  $$ select * from public.world_marks(current_setting('t.world')::uuid) $$,
  '42501', null,
  'someone outside the world reads none'
);

select tests.act_as_anon();
select throws_ok(
  $$ select * from public.world_marks(current_setting('t.world')::uuid) $$,
  '42501', null,
  'nor does a visitor'
);

select * from finish();
rollback;
