begin;
select plan(8);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select tests.age_account(current_setting('t.ada')::uuid);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select tests.age_account(current_setting('t.bo')::uuid);
select set_config('t.listed', gen_random_uuid()::text, true);
select set_config('t.linked', gen_random_uuid()::text, true);
select set_config('t.private', gen_random_uuid()::text, true);
select set_config('t.suspended', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.listed')::uuid, 'Holt');
select public.create_world(current_setting('t.linked')::uuid, 'Fen');
select public.create_world(current_setting('t.private')::uuid, 'Carrow');
select public.set_visibility(current_setting('t.listed')::uuid, 'listed');
select public.set_visibility(current_setting('t.linked')::uuid, 'link');
select tests.act_as(current_setting('t.bo')::uuid);
select public.create_world(current_setting('t.suspended')::uuid, 'Wick');
select public.set_visibility(current_setting('t.suspended')::uuid, 'listed');
select tests.act_as_postgres();
update public.worlds set description = 'Islands in a cold sea.', card_drawn_at = '2026-06-01T12:00:00Z'
  where id = current_setting('t.listed')::uuid;
update public.worlds set description = 'Marsh and reed.', card_drawn_at = '2026-06-02T12:00:00Z'
  where id = current_setting('t.linked')::uuid;
update public.profiles set suspended_at = now() where id = current_setting('t.bo')::uuid;

select tests.act_as_anon();
select results_eq(
  $$ select name, description, owner_name, card_drawn_at, listed
     from public.world_head(current_setting('t.listed')::uuid) $$,
  $$ values ('Holt', 'Islands in a cold sea.', 'Ada', '2026-06-01T12:00:00Z'::timestamptz, true) $$,
  'anyone reads a listed world as its card in the gallery shows it'
);
select results_eq(
  $$ select name, description, owner_name, card_drawn_at, listed
     from public.world_head(current_setting('t.linked')::uuid) $$,
  $$ values ('Fen', null::text, null::text, '2026-06-02T12:00:00Z'::timestamptz, false) $$,
  'a world open to its link is named with its card, without its description or whose it is, and not as listed'
);
select is_empty(
  $$ select 1 from public.world_head(current_setting('t.private')::uuid) $$,
  'a private world is named to no one'
);
select is_empty(
  $$ select 1 from public.world_head(current_setting('t.suspended')::uuid) $$,
  'nor is a listed one whose owner is suspended'
);
select is_empty(
  $$ select 1 from public.world_head(gen_random_uuid()) $$,
  'nor an id that is no world''s'
);

select tests.act_as(current_setting('t.ada')::uuid);
select public.renew_public_link(current_setting('t.linked')::uuid);
select tests.act_as_anon();
select results_eq(
  $$ select name from public.world_head(current_setting('t.linked')::uuid) $$,
  $$ values ('Fen') $$,
  'a world whose link was renewed is still named by its address'
);

select tests.act_as(current_setting('t.ada')::uuid);
select public.set_visibility(current_setting('t.linked')::uuid, 'private');
select public.trash_world(current_setting('t.listed')::uuid);
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.world_head(current_setting('t.linked')::uuid) $$,
  'made private, it is named no longer'
);
select is_empty(
  $$ select 1 from public.world_head(current_setting('t.listed')::uuid) $$,
  'a listed world moved to the trash is named no longer'
);

select * from finish();
rollback;
