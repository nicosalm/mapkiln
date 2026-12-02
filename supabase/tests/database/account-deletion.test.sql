begin;
select plan(9);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.ada_world', gen_random_uuid()::text, true);
select set_config('t.bo_world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.ada_world')::uuid, 'Ada''s');
select tests.act_as(current_setting('t.bo')::uuid);
select public.create_world(current_setting('t.bo_world')::uuid, 'Bo''s');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.bo_world')::uuid, current_setting('t.ada')::uuid, 'editor'),
       (current_setting('t.ada_world')::uuid, current_setting('t.bo')::uuid, 'viewer');

create function pg_temp.purges(p_world text) returns int language sql as $$
  select count(*)::int from net.http_request_queue where url like '%/world/' || p_world || '/purge';
$$;

select tests.act_as(current_setting('t.ada')::uuid);
select lives_ok($$ select public.delete_my_account() $$, 'a person deletes their account');
select tests.act_as_postgres();
select is_empty($$ select 1 from public.worlds where id = current_setting('t.ada_world')::uuid $$, 'the worlds they owned go');
select is(pg_temp.purges(current_setting('t.ada_world')), 1, 'and each one''s room is told to empty itself');
select isnt_empty($$ select 1 from public.worlds where id = current_setting('t.bo_world')::uuid $$, 'others'' worlds stay');
select is_empty(
  $$ select 1 from public.world_members where user_id = current_setting('t.ada')::uuid $$,
  'their place in others'' worlds goes'
);
select is_empty($$ select 1 from public.profiles where id = current_setting('t.ada')::uuid $$, 'their profile goes');
select is_empty($$ select 1 from auth.users where id = current_setting('t.ada')::uuid $$, 'and their account');

select ok(
  not has_function_privilege('anon', 'public.delete_my_account()', 'execute'),
  'someone signed out deletes nothing'
);

-- The trash, emptied of worlds there longer than its days.
select set_config('t.old', gen_random_uuid()::text, true);
select set_config('t.recent', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.bo')::uuid);
select public.create_world(current_setting('t.old')::uuid, 'Old');
select public.create_world(current_setting('t.recent')::uuid, 'Recent');
select tests.act_as_postgres();
update public.worlds set deleted_at = now() - make_interval(days => private.trash_days() + 1) where id = current_setting('t.old')::uuid;
update public.worlds set deleted_at = now() - make_interval(days => private.trash_days() - 1) where id = current_setting('t.recent')::uuid;
select private.empty_trash();
select results_eq(
  $$ select id from public.worlds where id in (current_setting('t.old')::uuid, current_setting('t.recent')::uuid) $$,
  $$ values (current_setting('t.recent')::uuid) $$,
  'the trash keeps a world its days, and deletes it for good after'
);

select * from finish();
rollback;
