-- A world keeps its versions for as long as its owner's plan says (PLAN D87, D99): 30 days on the
-- free plan, which said 7 and held no one to it, and always with Supporter. Until now nothing but
-- deleting the world took a version away. The log of scheduled jobs, which grew by some 2,900 rows
-- a day for good, is kept for a week.

update public.entitlement_config set updated_at = now(), config = $config${
  "free": { "maxWorlds": 3, "maxEditors": 2, "historyDays": 30, "exportPngPx": 4096, "features": [] },
  "tiers": {
    "supporter": { "maxWorlds": 50, "maxEditors": 10, "historyDays": null, "exportPngPx": 8192, "features": ["exportSvg", "commercialUse"] }
  },
  "fairUseWorlds": 1000
}$config$;

-- When a world was last given to another account, whose plan may keep fewer versions.
alter table public.worlds add column owner_changed_at timestamptz;
create function private.note_new_owner()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.owner_changed_at := now();
  return new;
end;
$$;
create trigger note_new_owner before update of owner_id on public.worlds
  for each row when (old.owner_id <> new.owner_id) execute function private.note_new_owner();

-- How long after a plan ends, or a world changes hands, the versions kept until then stay.
create function private.history_grace_days() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 30 $$;

-- Versions deleted at once: R2 deletes at most 1,000 objects in one call.
create function private.versions_per_purge() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 1000 $$;

-- Deletes the versions past what their worlds' owners' plans keep, and has the realtime Worker
-- delete their states from R2. A world's newest version always stays: a room that has lost what
-- it stored brings the world back from it.
create function private.expire_versions()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  gone jsonb;
begin
  loop
    with owners as materialized (
      select o.owner_id, private.quota_of(o.owner_id, 'historyDays') as days
      from (select distinct w.owner_id from public.worlds w) o
      where not exists (
        select 1 from public.entitlements e
        where e.user_id = o.owner_id and e.ends_at <= now()
          and e.ends_at > now() - make_interval(days => private.history_grace_days())
      )
    ),
    expired as (
      select v.id
      from public.world_versions v
      join public.worlds w on w.id = v.world_id
      join owners on owners.owner_id = w.owner_id
      where v.created_at < now() - make_interval(days => owners.days)
        and (w.owner_changed_at is null
             or w.owner_changed_at <= now() - make_interval(days => private.history_grace_days()))
        and exists (
          select 1 from public.world_versions newer
          where newer.world_id = v.world_id and newer.created_at > v.created_at
        )
      limit private.versions_per_purge()
    ),
    deleted as (
      delete from public.world_versions v using expired
      where v.id = expired.id
      returning v.world_id, v.id
    )
    select jsonb_agg(jsonb_build_object('world', d.world_id, 'version', d.id)) into gone from deleted d;
    exit when gone is null;
    -- A path of its own for each batch: a message kept to be told again gives way to a later one of the same path.
    perform private.tell_worker('/versions/purge/' || gen_random_uuid(), jsonb_build_object('versions', gone));
  end loop;
end;
$$;
revoke execute on function private.expire_versions() from public;
select cron.schedule('expire-versions', '37 4 * * *', 'select private.expire_versions()');

create function private.job_log_days() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 7 $$;

create function private.trim_job_log()
returns void
language sql security definer set search_path = ''
as $$
  delete from cron.job_run_details
  where start_time < now() - make_interval(days => private.job_log_days());
$$;
revoke execute on function private.trim_job_log() from public;
select cron.schedule('trim-job-log', '47 4 * * *', 'select private.trim_job_log()');
