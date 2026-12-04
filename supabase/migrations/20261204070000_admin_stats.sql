-- Stats for the admin area (PLAN D49): plain queries on demand, of accounts and worlds, guests
-- aside. Whether people come back is read from when each account last opened the app, which a
-- signed-in session notes as it opens, at most once an hour.

alter table public.profiles add column last_seen_at timestamptz;

-- How long a note of being seen holds before another is written.
create function private.seen_every() returns interval
language sql immutable parallel safe set search_path = ''
as $$ select interval '1 hour' $$;

create function public.note_seen()
returns void
language sql security definer set search_path = ''
as $$
  update public.profiles set last_seen_at = now()
  where id = (select auth.uid())
    and (last_seen_at is null or last_seen_at < now() - private.seen_every());
$$;
revoke execute on function public.note_seen() from public, anon;
grant execute on function public.note_seen() to authenticated;

-- The numbers the admin area's stats page shows, as of now, with sign-ups a day over the last
-- days asked for. The first week's return is read of the accounts made 7 to 14 days ago, whose
-- first week is over: how many were seen a week or more after they signed up.
create function public.admin_stats(p_days integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with days as (
    select generate_series(
      (now() at time zone 'utc')::date - (p_days - 1),
      (now() at time zone 'utc')::date,
      interval '1 day'
    )::date as day
  ),
  signups as (
    select d.day, count(u.id) as accounts
    from days d
    left join auth.users u on (u.created_at at time zone 'utc')::date = d.day
    group by d.day
  ),
  cohort as (
    select u.created_at, p.last_seen_at
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.created_at >= now() - interval '14 days' and u.created_at < now() - interval '7 days'
  )
  select jsonb_build_object(
    'accounts', (select count(*) from auth.users),
    'newThisWeek', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'seenThisWeek', (select count(*) from public.profiles where last_seen_at >= now() - interval '7 days'),
    'seenThisMonth', (select count(*) from public.profiles where last_seen_at >= now() - interval '30 days'),
    'worlds', (select count(*) from public.worlds where deleted_at is null),
    'worldsInTrash', (select count(*) from public.worlds where deleted_at is not null),
    'sharedByLink', (select count(*) from public.worlds where deleted_at is null and visibility = 'link'),
    'listed', (select count(*) from public.worlds where deleted_at is null and visibility = 'listed'),
    'worldBytes', (select coalesce(sum(doc_bytes), 0) from public.worlds),
    'versionBytes', (select coalesce(sum(doc_bytes), 0) from public.world_versions),
    'firstWeekCohort', (select count(*) from cohort),
    'firstWeekReturned', (select count(*) from cohort where last_seen_at >= created_at + interval '7 days'),
    'signups', (select jsonb_agg(jsonb_build_object('day', day, 'accounts', accounts) order by day) from signups)
  );
$$;
revoke execute on function public.admin_stats(integer) from public, anon, authenticated;
grant execute on function public.admin_stats(integer) to service_role;
