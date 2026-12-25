begin;
select plan(13);

select set_config('t.owner', tests.create_user('Owner')::text, true);
select set_config('t.bo', tests.create_user('Bo')::text, true);
select set_config('t.world', gen_random_uuid()::text, true);
select tests.act_as(current_setting('t.owner')::uuid);
select public.create_world(current_setting('t.world')::uuid, 'Aldmere');
select set_config('t.fen', gen_random_uuid()::text, true);
select public.create_world(current_setting('t.fen')::uuid, 'Fen');
select tests.act_as_postgres();
insert into public.world_members (world_id, user_id, role)
values (current_setting('t.world')::uuid, current_setting('t.bo')::uuid, 'editor');

-- What is kept to be told of this world, and how often it has been sent.
create function pg_temp.kept(p_what text) returns private.worker_messages language sql as $$
  select * from private.worker_messages where path = '/world/' || current_setting('t.world') || p_what;
$$;
create function pg_temp.sent(p_what text) returns integer language sql as $$
  select count(*)::integer from net.http_request_queue
  where url like '%/world/' || current_setting('t.world') || p_what;
$$;
-- The Worker answers what it was last told of this world.
create function pg_temp.answer(p_what text, p_status integer) returns void language sql as $$
  insert into net._http_response (id, status_code) values ((pg_temp.kept(p_what)).request_id, p_status);
$$;

-- Kept until it is answered

select tests.act_as(current_setting('t.owner')::uuid);
select public.set_member_role(current_setting('t.world')::uuid, current_setting('t.bo')::uuid, 'viewer');
select tests.act_as_postgres();
select is((pg_temp.kept('/refresh')).tries, 1, 'a role changed is kept to be told to the room');
select private.settle_worker_messages();
select is((pg_temp.kept('/refresh')).tries, 1, 'and is not told again at once');
select pg_temp.answer('/refresh', 204);
select private.settle_worker_messages();
select is((pg_temp.kept('/refresh')).path, null, 'once the Worker has answered, it is let go');

-- Told again where the Worker failed, or never answered

select tests.act_as(current_setting('t.owner')::uuid);
select public.remove_member(current_setting('t.world')::uuid, current_setting('t.bo')::uuid);
select tests.act_as_postgres();
select pg_temp.answer('/refresh', 500);
select private.settle_worker_messages();
select is((pg_temp.kept('/refresh')).tries, 1, 'a failure keeps someone''s removal to be told');
select set_config('t.sent', pg_temp.sent('/refresh')::text, true);
update private.worker_messages set sent_at = now() - private.message_retry_after(1) - interval '1 second'
where path = (pg_temp.kept('/refresh')).path;
select private.settle_worker_messages();
select is((pg_temp.kept('/refresh')).tries, 2, 'and once it has waited, it is told again');
select is(pg_temp.sent('/refresh'), current_setting('t.sent')::integer + 1, 'by a message of its own');
select private.settle_worker_messages();
select is((pg_temp.kept('/refresh')).tries, 2, 'and then waits anew');
select is(
  array[private.message_retry_after(1), private.message_retry_after(2), private.message_retry_after(40)],
  array[interval '2 minutes', interval '4 minutes', interval '6 hours'],
  'longer each time, up to a limit'
);

-- A later word takes the place of an earlier one

select private.purge_photos(current_setting('t.bo')::uuid, 'first');
select private.purge_photos(current_setting('t.bo')::uuid, 'second');
select results_eq(
  $$ select body ->> 'keep', tries from private.worker_messages
     where path = '/account/' || current_setting('t.bo') || '/photos' $$,
  $$ values ('second', 1) $$,
  'the photo to keep is the last one named, so none told again deletes a newer one'
);

-- A world deleted for good, and a card

select tests.act_as(current_setting('t.owner')::uuid);
select public.trash_world(current_setting('t.world')::uuid);
select public.delete_world(current_setting('t.world')::uuid);
select tests.act_as_postgres();
select is((pg_temp.kept('/purge')).tries, 1, 'a deleted world is kept to be purged, though its row is gone');
select private.ask_for_card(current_setting('t.fen')::uuid);
select is_empty(
  $$ select 1 from private.worker_messages where path = '/world/' || current_setting('t.fen') || '/card' $$,
  'a card is not kept, as it is asked for again by itself'
);

-- No one's to read

select tests.act_as(current_setting('t.owner')::uuid);
select throws_ok($$ select 1 from private.worker_messages $$, '42501', null, 'no account reads the messages');
select tests.act_as_postgres();
select is(
  (select count(*)::integer from cron.job where jobname in ('settle-worker-messages', 'ask-for-cards') and schedule = '* * * * *'),
  2,
  'both are seen to every minute'
);

select * from finish();
rollback;
