begin;
select plan(8);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.editor', tests.create_user('Editor')::text, true);
select set_config('t.viewer', tests.create_user('Viewer')::text, true);
select set_config('t.stranger', tests.create_user('Stranger')::text, true);
select set_config('t.admin', gen_random_uuid()::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Holt');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role) values
  (current_setting('t.world')::uuid, current_setting('t.editor')::uuid, 'editor'),
  (current_setting('t.world')::uuid, current_setting('t.viewer')::uuid, 'viewer');
-- The editor pays for a plan of their own; the world's owner pays for none.
insert into public.entitlements (user_id, source, tier, reason, granted_by)
values (current_setting('t.editor')::uuid, 'grant', 'supporter', 'their own', current_setting('t.admin')::uuid);

select tests.act_as_anon();
select is(
  public.free_entitlements(),
  '{"maxWorlds": 3, "maxEditors": 2, "historyDays": 30, "exportPngPx": 4096, "features": []}'::jsonb,
  'anyone reads the free tier''s entitlements'
);
select throws_ok(
  $$ select public.world_entitlements(current_setting('t.world')::uuid) $$,
  '42501', null,
  'and no world''s without signing in'
);

select tests.act_as(current_setting('t.editor')::uuid);
select is(
  public.world_entitlements(current_setting('t.world')::uuid),
  public.free_entitlements(),
  'a world is exported as its owner''s plan allows: a plan of someone else in it adds nothing'
);

select tests.act_as_postgres();
insert into public.entitlements (user_id, source, tier, reason, granted_by)
values (current_setting('t.owner')::uuid, 'grant', 'supporter', 'a tester', current_setting('t.admin')::uuid);

select tests.act_as(current_setting('t.owner')::uuid);
select is(
  public.world_entitlements(current_setting('t.world')::uuid),
  public.my_entitlements(),
  'its owner reads their own'
);
select tests.act_as(current_setting('t.viewer')::uuid);
select is(
  public.world_entitlements(current_setting('t.world')::uuid) -> 'exportPngPx',
  '8192'::jsonb,
  'and everyone in it the owner''s: the larger image'
);
select ok(
  public.world_entitlements(current_setting('t.world')::uuid) -> 'features' ? 'exportSvg',
  'and SVG'
);

select tests.act_as(current_setting('t.stranger')::uuid);
select throws_ok(
  $$ select public.world_entitlements(current_setting('t.world')::uuid) $$,
  '42501', null,
  'someone outside the world reads nothing of its owner''s plan'
);

select tests.act_as(current_setting('t.owner')::uuid);
select public.trash_world(current_setting('t.world')::uuid);
select tests.act_as(current_setting('t.editor')::uuid);
select throws_ok(
  $$ select public.world_entitlements(current_setting('t.world')::uuid) $$,
  '42501', null,
  'nor does a member of a world in the trash'
);

select * from finish();
rollback;
