begin;
select plan(6);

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
update public.worlds set updated_at = '2026-06-01T12:00:00Z' where id = current_setting('t.listed')::uuid;
update public.profiles set suspended_at = now() where id = current_setting('t.bo')::uuid;

select tests.act_as_anon();
select results_eq(
  $$ select changed_at from public.sitemap_worlds(1000, 0) where id = current_setting('t.listed')::uuid $$,
  $$ values ('2026-06-01T12:00:00Z'::timestamptz) $$,
  'anyone reads a listed world in the sitemap, with when it last changed'
);
select is_empty(
  $$ select 1 from public.sitemap_worlds(1000, 0) where id = current_setting('t.linked')::uuid $$,
  'a world open to its link is in no sitemap'
);
select is_empty(
  $$ select 1 from public.sitemap_worlds(1000, 0) where id = current_setting('t.private')::uuid $$,
  'nor is a private one'
);
select is_empty(
  $$ select 1 from public.sitemap_worlds(1000, 0) where id = current_setting('t.suspended')::uuid $$,
  'nor one whose owner is suspended'
);
select is(
  (select count(*)::integer from public.sitemap_worlds(1000000, 0)) <= private.sitemap_page_max(),
  true,
  'a page holds no more than its most, whatever is asked'
);

select tests.act_as(current_setting('t.ada')::uuid);
select public.trash_world(current_setting('t.listed')::uuid);
select tests.act_as_anon();
select is_empty(
  $$ select 1 from public.sitemap_worlds(1000, 0) where id = current_setting('t.listed')::uuid $$,
  'a listed world moved to the trash leaves it'
);

select * from finish();
rollback;
