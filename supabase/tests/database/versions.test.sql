begin;
select plan(15);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.editor', tests.create_user('Editor')::text, true);
select set_config('t.viewer', tests.create_user('Viewer')::text, true);
select set_config('t.stranger', tests.create_user('Stranger')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Holt');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role) values
  (current_setting('t.world')::uuid, current_setting('t.editor')::uuid, 'editor'),
  (current_setting('t.world')::uuid, current_setting('t.viewer')::uuid, 'viewer');
-- The room's daily version, written with the secret key.
insert into public.world_versions (id, world_id, kind, doc_bytes, schema_version, created_at)
values (gen_random_uuid(), current_setting('t.world')::uuid, 'daily', 900, 4, now() - interval '1 hour');

select tests.act_as(current_setting('t.editor')::uuid);
select lives_ok(
  $$ select public.add_world_version(current_setting('t.world')::uuid, gen_random_uuid(), 'named', '  Before the war  ', 1200, 4) $$,
  'an editor keeps a version by name'
);
select results_eq(
  $$ select kind, name, creator_name from public.world_history(current_setting('t.world')::uuid) $$,
  $$ values ('named', 'Before the war', 'Editor'), ('daily', null, null) $$,
  'the history lists it newest first, its name trimmed and who kept it, beside the room''s'
);
select throws_ok(
  $$ select public.add_world_version(current_setting('t.world')::uuid, gen_random_uuid(), 'daily', null, 1200, 4) $$,
  '42501', null,
  'a daily version is the room''s to keep'
);
select throws_ok(
  $$ select public.add_world_version(current_setting('t.world')::uuid, gen_random_uuid(), 'named', '   ', 1200, 4) $$,
  '23514', null,
  'a version kept by name has one'
);

select tests.act_as_postgres();
update public.profiles set photo_key = 'avatars/' || id || '/EEEEEEEEEEEEEEEEEEEEEE.webp', photo_shown = false where id = current_setting('t.editor')::uuid;
select tests.act_as(current_setting('t.owner')::uuid);
select is(
  (select creator_photo from public.world_history(current_setting('t.world')::uuid) where kind = 'named'),
  null,
  'whoever kept a version and hid their photo shows it to no one else'
);

select tests.act_as(current_setting('t.owner')::uuid);
select lives_ok(
  $$ select public.add_world_version(current_setting('t.world')::uuid, gen_random_uuid(), 'restore', null, 1300, 4) $$,
  'the owner keeps the world as it stood before a restore'
);
select is(
  (select count(*)::integer from public.world_history(current_setting('t.world')::uuid)), 3,
  'and sees every version'
);

select tests.act_as(current_setting('t.viewer')::uuid);
select throws_ok(
  $$ select * from public.world_history(current_setting('t.world')::uuid) $$,
  '42501', null,
  'a viewer sees no versions'
);
select throws_ok(
  $$ select public.add_world_version(current_setting('t.world')::uuid, gen_random_uuid(), 'named', 'Mine', 10, 4) $$,
  '42501', null,
  'and keeps none'
);

select tests.act_as(current_setting('t.stranger')::uuid);
select throws_ok(
  $$ select * from public.world_history(current_setting('t.world')::uuid) $$,
  '42501', null,
  'nor does anyone outside the world'
);

select tests.act_as(current_setting('t.editor')::uuid);
select throws_ok(
  $$ select * from public.world_versions $$,
  '42501', null,
  'the table is read through the history alone'
);
select throws_ok(
  $$ insert into public.world_versions (id, world_id, kind, doc_bytes, schema_version) values (gen_random_uuid(), current_setting('t.world')::uuid, 'daily', 1, 4) $$,
  '42501', null,
  'and written through the functions alone'
);

select tests.act_as_postgres();
insert into public.world_versions (id, world_id, kind, name, doc_bytes, schema_version, created_by)
select gen_random_uuid(), current_setting('t.world')::uuid, 'named', 'Kept ' || n, 10, 4, current_setting('t.editor')::uuid
from generate_series(1, private.versions_per_world_per_day() - 2) n;
select tests.act_as(current_setting('t.editor')::uuid);
select throws_ok(
  $$ select public.add_world_version(current_setting('t.world')::uuid, gen_random_uuid(), 'named', 'One more', 10, 4) $$,
  '54000', null,
  'a day''s versions kept by people have a limit'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.trash_world(current_setting('t.world')::uuid);
select tests.act_as(current_setting('t.editor')::uuid);
select throws_ok(
  $$ select * from public.world_history(current_setting('t.world')::uuid) $$,
  '42501', null,
  'a world in the trash shows its versions to no editor'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.delete_my_account();
select tests.act_as_postgres();
select is(
  (select count(*)::integer from public.world_versions where world_id = current_setting('t.world')::uuid), 0,
  'a world''s versions go with it'
);

select * from finish();
rollback;
