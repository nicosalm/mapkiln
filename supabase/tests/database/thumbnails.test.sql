begin;
select plan(9);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.editor', tests.create_user('Editor')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Holt');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.world')::uuid, current_setting('t.editor')::uuid, 'editor');
update public.worlds set updated_at = '2026-01-01' where id = current_setting('t.world')::uuid;

select tests.act_as(current_setting('t.owner')::uuid);
select is(
  public.set_thumbnail(current_setting('t.world')::uuid, 1000), null,
  'the owner sets the first thumbnail, and there was none before'
);
select is(
  public.set_thumbnail(current_setting('t.world')::uuid, 2000),
  'thumbnails/' || current_setting('t.world') || '/1000',
  'a newer one says which it replaces, for the server to delete'
);
select is(
  (select thumbnail_key from public.my_worlds() where id = current_setting('t.world')::uuid),
  'thumbnails/' || current_setting('t.world') || '/2000',
  'the owner''s list names it'
);
select is(
  public.set_thumbnail(current_setting('t.world')::uuid, 1500),
  'thumbnails/' || current_setting('t.world') || '/1500',
  'an older one, from a tab that drew earlier, replaces nothing and is the one to delete'
);
select is(
  public.set_thumbnail(current_setting('t.world')::uuid, 2000), null,
  'the same one again deletes nothing'
);

select tests.act_as(current_setting('t.editor')::uuid);
select throws_ok(
  $$ select public.set_thumbnail(current_setting('t.world')::uuid, 3000) $$,
  '42501', null, 'an editor sets none'
);
select is(
  (select thumbnail_key from public.my_worlds() where id = current_setting('t.world')::uuid), null,
  'and is never told the owner''s, which shows on the owner''s page alone'
);
select throws_ok(
  $$ update public.worlds set thumbnail_key = 'thumbnails/elsewhere' where id = current_setting('t.world')::uuid $$,
  '42501', null, 'nor writes the key straight to the row'
);

select tests.act_as_postgres();
select is(
  (select updated_at from public.worlds where id = current_setting('t.world')::uuid), '2026-01-01'::timestamptz,
  'a new thumbnail is no change to the world'
);

select * from finish();
rollback;
