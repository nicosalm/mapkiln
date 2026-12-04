begin;
select plan(12);

select set_config('t.ada', tests.create_user('Ada')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.cy', tests.create_user('Cy')::text, true);
select set_config('t.di', tests.create_user('Di')::text, true);
select set_config('t.holt', gen_random_uuid()::text, true);
select set_config('t.gone', gen_random_uuid()::text, true);
select set_config('t.mine', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.ada')::uuid);
select public.create_world(current_setting('t.holt')::uuid, 'Holt');
select public.create_world(current_setting('t.gone')::uuid, 'Gone');
select public.trash_world(current_setting('t.gone')::uuid);
select tests.act_as(current_setting('t.di')::uuid);
select public.create_world(current_setting('t.mine')::uuid, 'Mine');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role) values
  (current_setting('t.holt')::uuid, current_setting('t.bo')::uuid, 'editor'),
  (current_setting('t.holt')::uuid, current_setting('t.di')::uuid, 'viewer');

-- Only the service role acts

select tests.act_as(current_setting('t.ada')::uuid);
select throws_ok(
  $$ select public.admin_transfer_world(current_setting('t.holt')::uuid, current_setting('t.cy')::uuid) $$,
  '42501', null,
  'an account cannot give a world away as an admin does'
);
select throws_ok(
  $$ select public.admin_delete_account(current_setting('t.bo')::uuid) $$,
  '42501', null,
  'nor delete another account'
);

select tests.act_as_service_role();

-- Suspended

select public.admin_mark_suspended(current_setting('t.bo')::uuid, true);
select ok(
  (public.admin_account(current_setting('t.bo')::uuid) ->> 'suspendedAt') is not null,
  'an account marked suspended shows when'
);
select public.admin_mark_suspended(current_setting('t.bo')::uuid, false);
select ok(
  (public.admin_account(current_setting('t.bo')::uuid) ->> 'suspendedAt') is null,
  'and no longer once the suspension ends'
);

-- A world given to another account

select public.admin_transfer_world(current_setting('t.holt')::uuid, current_setting('t.cy')::uuid);
select results_eq(
  $$ select user_id, role::text from public.world_members
     where world_id = current_setting('t.holt')::uuid and role in ('owner', 'editor') order by role, user_id $$,
  $$ select * from (values
       (current_setting('t.cy')::uuid, 'owner'),
       (current_setting('t.ada')::uuid, 'editor'),
       (current_setting('t.bo')::uuid, 'editor')
     ) as expected (user_id, role) order by role, user_id $$,
  'a world given away has its new owner, and the one who owned it stays on to edit'
);
select is(
  (select owner_id from public.worlds where id = current_setting('t.holt')::uuid),
  current_setting('t.cy')::uuid,
  'and counts as the new owner''s'
);
select lives_ok(
  $$ select public.admin_transfer_world(current_setting('t.holt')::uuid, current_setting('t.cy')::uuid) $$,
  'giving it to its owner changes nothing'
);
select throws_ok(
  $$ select public.admin_transfer_world(current_setting('t.holt')::uuid, gen_random_uuid()) $$,
  'P0002', null,
  'and no world goes to an account that does not exist'
);

-- Back from the trash

select ok(public.admin_restore_world(current_setting('t.gone')::uuid), 'a world comes back from the trash');
select ok(
  not public.admin_restore_world(current_setting('t.holt')::uuid),
  'and one not in it is left as it is'
);

-- An account deleted

select public.admin_delete_account(current_setting('t.di')::uuid);
select tests.act_as_postgres();
select ok(
  not exists (select 1 from public.worlds where id = current_setting('t.mine')::uuid)
  and not exists (select 1 from auth.users where id = current_setting('t.di')::uuid),
  'a deleted account goes with the worlds it owned'
);
select ok(
  exists (select 1 from public.worlds where id = current_setting('t.holt')::uuid)
  and not exists (
    select 1 from public.world_members
    where world_id = current_setting('t.holt')::uuid and user_id = current_setting('t.di')::uuid
  ),
  'and leaves the worlds it was in to their owners'
);

select * from finish();
rollback;
