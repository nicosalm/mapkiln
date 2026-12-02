begin;
select plan(3);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Aldmere');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.world')::uuid, current_setting('t.bo')::uuid, 'editor');

create function pg_temp.calls() returns int language sql as $$
  select count(*)::int from net.http_request_queue
  where url like '%/world/' || current_setting('t.world') || '/refresh';
$$;

select is(pg_temp.calls(), 0, 'someone joining sends the room no word');

select tests.act_as(current_setting('t.owner')::uuid);
select public.set_member_role(current_setting('t.world')::uuid, current_setting('t.bo')::uuid, 'viewer');
select tests.act_as_postgres();
select is(pg_temp.calls(), 1, 'a role changed tells the room');

select tests.act_as(current_setting('t.owner')::uuid);
select public.set_visibility(current_setting('t.world')::uuid, 'link');
select tests.act_as_postgres();
select is(pg_temp.calls(), 2, 'and so does the world opening to its link');

select * from finish();
rollback;
