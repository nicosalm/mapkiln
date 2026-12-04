begin;
select plan(4);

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
-- The owner bought the founder lifetime; the editor's was refunded, and Ultimate alone is no
-- founder's; staff granted it to the one who left.
insert into public.entitlements (user_id, source, source_ref, product, tier, ends_at) values
  (current_setting('t.owner')::uuid, 'purchase', 'cs_' || gen_random_uuid(), 'founder_lifetime', 'ultimate', null),
  (current_setting('t.editor')::uuid, 'purchase', 'cs_' || gen_random_uuid(), 'founder_lifetime', 'ultimate', now() - interval '1 second');
insert into public.entitlements (user_id, source, product, tier, reason, granted_by) values
  (current_setting('t.editor')::uuid, 'grant', null, 'ultimate', 'A tester', gen_random_uuid()),
  (current_setting('t.former')::uuid, 'grant', 'founder_lifetime', 'ultimate', 'An early tester', gen_random_uuid());

select tests.act_as(current_setting('t.editor')::uuid);
select set_eq(
  $$ select user_id, founder from public.world_marks(current_setting('t.world')::uuid) $$,
  $$ values (current_setting('t.owner')::uuid, true), (current_setting('t.editor')::uuid, false),
            (current_setting('t.former')::uuid, true) $$,
  'someone in a world reads its members and whoever kept a version, each a founder while their row runs'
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

select tests.act_as(current_setting('t.owner')::uuid);
select public.set_visibility(current_setting('t.world')::uuid, 'listed');
select tests.act_as_anon();
select is(
  (select founder from public.gallery_card(current_setting('t.world')::uuid)),
  true,
  'the gallery''s card marks its founder as before'
);

select * from finish();
rollback;
