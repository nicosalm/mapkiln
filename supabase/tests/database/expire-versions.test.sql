begin;
select plan(11);

select set_config('t.free', tests.create_user('Free')::text, true);
select set_config('t.supporter', tests.create_user('Supporter')::text, true);
select set_config('t.lapsed', tests.create_user('Lapsed')::text, true);
select set_config('t.long_lapsed', tests.create_user('Long lapsed')::text, true);

create function pg_temp.world(p_who text) returns uuid language sql stable as $$
  select id from public.worlds where owner_id = current_setting('t.' || p_who)::uuid;
$$;
-- How old each version of someone's world is, in days, newest first.
create function pg_temp.ages(p_who text) returns integer[] language sql as $$
  select array_agg((extract(epoch from now() - created_at) / 86400)::integer order by created_at desc)
  from public.world_versions where world_id = pg_temp.world(p_who);
$$;

do $$
declare
  who text;
  age integer;
begin
  foreach who in array array['free', 'supporter', 'lapsed', 'long_lapsed'] loop
    perform tests.act_as(current_setting('t.' || who)::uuid);
    perform public.create_world(gen_random_uuid(), 'Holt');
    perform tests.act_as_postgres();
    foreach age in array array[1, 29, 31, 90] loop
      insert into public.world_versions (id, world_id, kind, doc_bytes, schema_version, created_at)
      values (gen_random_uuid(), pg_temp.world(who), 'daily', 900, 4, now() - make_interval(days => age));
    end loop;
  end loop;
end;
$$;
insert into public.entitlements (user_id, source, source_ref, tier, starts_at, ends_at) values
  (current_setting('t.supporter')::uuid, 'purchase', 'sub_now', 'supporter', now() - interval '1 year', null),
  (current_setting('t.lapsed')::uuid, 'purchase', 'sub_lately', 'supporter', now() - interval '1 year', now() - interval '29 days'),
  (current_setting('t.long_lapsed')::uuid, 'purchase', 'sub_once', 'supporter', now() - interval '1 year', now() - interval '31 days');
select set_config('t.expired', (
  select jsonb_agg(id)::text from public.world_versions
  where world_id = pg_temp.world('free') and created_at < now() - interval '30 days'
), true);

select private.expire_versions();
select is(pg_temp.ages('free'), array[1, 29], 'a free world keeps the versions of its last 30 days');
select is(pg_temp.ages('supporter'), array[1, 29, 31, 90], 'a Supporter''s world keeps every version');
select is(pg_temp.ages('lapsed'), array[1, 29, 31, 90], 'nothing goes in the 30 days after Supporter ends');
select is(pg_temp.ages('long_lapsed'), array[1, 29], 'after them the free plan''s 30 days hold');
select is(
  (select count(distinct item ->> 'version')::integer
   from private.worker_messages m, jsonb_array_elements(m.body -> 'versions') item
   where m.path like '/versions/purge/%'
     and item ->> 'world' = pg_temp.world('free')::text
     and current_setting('t.expired')::jsonb ? (item ->> 'version')),
  2, 'the Worker is told which states to delete, and of which world'
);

-- A world given by a Supporter to an account on the free plan.
select set_config('t.given', pg_temp.world('supporter')::text, true);
create function pg_temp.given_count() returns integer language sql as $$
  select count(*)::integer from public.world_versions where world_id = current_setting('t.given')::uuid;
$$;
select public.admin_transfer_world(current_setting('t.given')::uuid, current_setting('t.free')::uuid);
select private.expire_versions();
select is(pg_temp.given_count(), 4, 'a world given to another account keeps its versions for 30 days');
update public.worlds set owner_changed_at = now() - interval '31 days' where id = current_setting('t.given')::uuid;
select private.expire_versions();
select is(pg_temp.given_count(), 2, 'and after them those its new owner''s plan keeps');
delete from public.worlds where id = current_setting('t.given')::uuid;

delete from public.world_versions where world_id = pg_temp.world('free');
insert into public.world_versions (id, world_id, kind, doc_bytes, schema_version, created_at) values
  (gen_random_uuid(), pg_temp.world('free'), 'daily', 900, 4, now() - interval '200 days'),
  (gen_random_uuid(), pg_temp.world('free'), 'daily', 900, 4, now() - interval '100 days');
select private.expire_versions();
select is(pg_temp.ages('free'), array[100], 'a world''s newest version stays, however old');

insert into cron.job_run_details (jobid, runid, username, start_time, end_time) values
  (1, -1, current_user, now() - interval '8 days', now() - interval '8 days'),
  (1, -2, current_user, now() - interval '6 days', now() - interval '6 days');
select private.trim_job_log();
select is((select count(*)::integer from cron.job_run_details where runid = -1), 0, 'the log of jobs lets go of what is over a week old');
select is((select count(*)::integer from cron.job_run_details where runid = -2), 1, 'and keeps the week');
select is(
  (select count(*)::integer from cron.job where jobname in ('expire-versions', 'trim-job-log') and active), 2,
  'both run each night'
);

select * from finish();
rollback;
