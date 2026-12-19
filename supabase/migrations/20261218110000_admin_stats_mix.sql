-- More of what the admin area's stats tell (PLAN D49, Nico's asks, 2026-12-18): the share of
-- accounts on Supporter, paid or granted; accounts by when they were last seen, for a chart of
-- activity; and how much people work together: worlds with more than one member, how many people
-- such a world has, its editors and viewers, and the worlds whose versions two or more people kept
-- in the last 30 days, which is as near to editing together as Postgres can tell.

create or replace function public.admin_stats(p_days integer)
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
  ),
  largest as (
    select w.id, w.name, w.owner_id, p.display_name, u.email, w.doc_bytes, w.deleted_at
    from public.worlds w
    join public.profiles p on p.id = w.owner_id
    join auth.users u on u.id = w.owner_id
    where w.doc_bytes is not null
    order by w.doc_bytes desc, w.id
    limit private.stats_list_length()
  ),
  live_worlds as (
    select w.id, (select count(*) from public.world_members m where m.world_id = w.id) as people
    from public.worlds w
    where w.deleted_at is null
  ),
  supporters as (
    select e.user_id, bool_or(e.source = 'purchase') as paid
    from public.entitlements e
    where e.tier = 'supporter' and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
    group by e.user_id
  ),
  karma as (
    select c.owner_id, sum(c.votes) as karma
    from private.gallery_cards c
    group by c.owner_id
    having sum(c.votes) > 0
    order by sum(c.votes) desc, c.owner_id
    limit private.stats_list_length()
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
    'signups', (select jsonb_agg(jsonb_build_object('day', day, 'accounts', accounts) order by day) from signups),
    'seenEarlier', (select count(*) from public.profiles where last_seen_at < now() - interval '30 days'),
    'neverSeen', (select count(*) from public.profiles where last_seen_at is null),
    'supporters', (select count(*) from supporters),
    'supportersPaid', (select count(*) from supporters where paid),
    'worldsShared', (select count(*) from live_worlds where people > 1),
    'sharedPeopleMedian', (
      select coalesce(percentile_cont(0.5) within group (order by people), 0) from live_worlds where people > 1
    ),
    'editors', (
      select count(*) from public.world_members m join public.worlds w on w.id = m.world_id
      where m.role = 'editor' and w.deleted_at is null
    ),
    'viewers', (
      select count(*) from public.world_members m join public.worlds w on w.id = m.world_id
      where m.role = 'viewer' and w.deleted_at is null
    ),
    'coEdited', (
      select count(*) from (
        select v.world_id from public.world_versions v
        where v.created_at >= now() - interval '30 days' and v.created_by is not null
        group by v.world_id
        having count(distinct v.created_by) > 1
      ) together
    ),
    'largestWorlds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'name', l.name, 'ownerId', l.owner_id, 'ownerName', l.display_name,
        'ownerEmail', l.email, 'docBytes', l.doc_bytes, 'deletedAt', l.deleted_at
      ) order by l.doc_bytes desc, l.id)
      from largest l
    ), '[]'::jsonb),
    'mostKarma', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', k.owner_id, 'name', p.display_name, 'email', u.email, 'karma', k.karma
      ) order by k.karma desc, k.owner_id)
      from karma k
      join public.profiles p on p.id = k.owner_id
      join auth.users u on u.id = k.owner_id
    ), '[]'::jsonb)
  );
$$;
