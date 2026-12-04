-- The admin area's lists a page at a time, each with how many there are in all, and what the
-- stats add (PLAN D46, D49, D86, D87): the founder places sold and those granted, the largest
-- worlds and the accounts with the most karma. The functions these take over from stay until the
-- app no longer calls them (PLAN §3, additive first).

-- The most rows a page of the admin area asks for.
create function private.admin_page_max() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 100 $$;

-- How many of a world's open flags the queue shows: the newest.
create function private.flags_shown() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 10 $$;

-- How long the stats' lists of worlds and accounts are.
create function private.stats_list_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 10 $$;

-- The founder lifetimes the offer sells (PLAN D87); those staff grant are extra.
create function private.founder_places() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 200 $$;

-- Founder lifetimes sold and not refunded: a refund ends the row, so its place returns.
create function private.founders_sold() returns integer
language sql stable set search_path = ''
as $$
  select count(*)::integer from public.entitlements e
  where e.product = private.founder_product() and e.source = 'purchase'
    and (e.ends_at is null or e.ends_at > now());
$$;

create function private.page_limit(p_limit integer) returns integer
language sql immutable parallel safe set search_path = ''
as $$ select least(greatest(coalesce(p_limit, 0), 0), private.admin_page_max()) $$;

revoke execute on function
  private.founders_sold(), private.page_limit(integer)
  from public;

-- Accounts found by email, name or id, the newest first, a page at a time.
create function public.admin_accounts(p_query text, p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with found as (
    select u.id, u.email::text as email, p.display_name::text as display_name, u.created_at,
           p.last_seen_at, p.suspended_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    where btrim(p_query) = ''
       or u.id::text = lower(btrim(p_query))
       or u.email ilike '%' || btrim(p_query) || '%'
       or p.display_name ilike '%' || btrim(p_query) || '%'
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id,
        'email', f.email,
        'displayName', f.display_name,
        'createdAt', f.created_at,
        'lastSeenAt', f.last_seen_at,
        'suspendedAt', f.suspended_at,
        'founder', private.holds_founder(f.id)
      ) order by f.created_at desc, f.id)
      from (
        select * from found order by created_at desc, id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) f
    ), '[]'::jsonb)
  );
$$;

-- One account as the admin area shows it, now with when it was last seen, its karma and whether it
-- is a founder, and how many worlds it owns, in the trash or not, which the page lists a page at a
-- time (`admin_account_worlds`). `worlds` stays for the app that still reads it.
create or replace function public.admin_account(p_user uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'displayName', p.display_name,
    'createdAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'lastSeenAt', p.last_seen_at,
    'suspendedAt', p.suspended_at,
    'secondFactor', exists (
      select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'
    ),
    'founder', private.holds_founder(u.id),
    'karma', (select coalesce(sum(c.votes), 0) from private.gallery_cards c where c.owner_id = u.id),
    'worldCount', (select count(*) from public.worlds w where w.owner_id = u.id),
    'trashCount', (select count(*) from public.worlds w where w.owner_id = u.id and w.deleted_at is not null),
    'worlds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'name', w.name,
        'docBytes', w.doc_bytes,
        'visibility', w.visibility,
        'updatedAt', w.updated_at,
        'deletedAt', w.deleted_at,
        'takedownReason', w.takedown_reason,
        'members', (select count(*) from public.world_members m where m.world_id = w.id)
      ) order by w.updated_at desc)
      from public.worlds w where w.owner_id = u.id
    ), '[]'::jsonb),
    'memberships', (
      select count(*) from public.world_members m where m.user_id = u.id and m.role <> 'owner'
    ),
    'entitlements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'source', e.source,
        'product', e.product,
        'tier', e.tier,
        'grants', e.grants,
        'reason', e.reason,
        'grantedBy', e.granted_by,
        'startsAt', e.starts_at,
        'endsAt', e.ends_at
      ) order by e.created_at desc)
      from public.entitlements e where e.user_id = u.id
    ), '[]'::jsonb),
    'effective', private.effective_entitlements(u.id),
    -- Postgres's clock, by which rows run and end: the page tells running from ended by it.
    'now', now()
  )
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_user;
$$;

-- The worlds an account owns, the last edited first, a page at a time.
create function public.admin_account_worlds(p_user uuid, p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'total', (select count(*) from public.worlds w where w.owner_id = p_user),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'name', w.name,
        'docBytes', w.doc_bytes,
        'visibility', w.visibility,
        'updatedAt', w.updated_at,
        'deletedAt', w.deleted_at,
        'takedownReason', w.takedown_reason,
        'members', (select count(*) from public.world_members m where m.world_id = w.id)
      ) order by w.updated_at desc, w.id)
      from (
        select * from public.worlds w where w.owner_id = p_user
        order by w.updated_at desc, w.id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) w
    ), '[]'::jsonb)
  );
$$;

-- The queue a page at a time: each world with flags still open, the one flagged most recently
-- first, with its newest flags and how many are open in all.
create function public.admin_flagged(p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with flagged as (
    select r.world_id, max(r.created_at) as newest, count(*) as open_flags
    from public.reports r
    where r.status = 'open'
    group by r.world_id
  )
  select jsonb_build_object(
    'total', (select count(*) from flagged),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'name', w.name,
        'visibility', w.visibility,
        'ownerId', w.owner_id,
        'ownerName', p.display_name,
        'flagCount', q.open_flags,
        'flags', (
          select jsonb_agg(jsonb_build_object(
            'id', r.id, 'kind', r.kind, 'note', r.details ->> 'note', 'createdAt', r.created_at
          ) order by r.created_at desc, r.id)
          from (
            select * from public.reports r
            where r.world_id = w.id and r.status = 'open'
            order by r.created_at desc, r.id
            limit private.flags_shown()
          ) r
        )
      ) order by q.newest desc, w.id)
      from (
        select * from flagged order by newest desc, world_id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) q
      join public.worlds w on w.id = q.world_id
      join public.profiles p on p.id = w.owner_id
    ), '[]'::jsonb)
  );
$$;

-- The worlds taken down now, the latest taken down first, a page at a time.
create function public.admin_taken_down(p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with taken as (
    select w.id, w.name, w.owner_id, w.takedown_reason,
           (select max(t.taken_at) from public.takedowns t where t.world_id = w.id) as taken_at
    from public.worlds w
    where w.takedown_reason is not null
  )
  select jsonb_build_object(
    'total', (select count(*) from taken),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'ownerId', t.owner_id,
        'ownerName', p.display_name,
        'reason', t.takedown_reason,
        'takenAt', t.taken_at
      ) order by t.taken_at desc nulls last, t.id)
      from (
        select * from taken order by taken_at desc nulls last, id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) t
      join public.profiles p on p.id = t.owner_id
    ), '[]'::jsonb)
  );
$$;

-- The batches of codes made, the newest first, a page at a time, each with how many are redeemed.
create function public.admin_batches(p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with batches as (
    select c.batch, min(c.tier) as tier, min(c.days) as days, min(c.expires_at) as expires_at,
           count(*) as made, count(c.redeemed_at) as redeemed, min(c.created_at) as made_at
    from public.promo_codes c
    group by c.batch
  )
  select jsonb_build_object(
    'total', (select count(*) from batches),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'batch', b.batch,
        'tier', b.tier,
        'days', b.days,
        'expiresAt', b.expires_at,
        'made', b.made,
        'redeemed', b.redeemed,
        'madeAt', b.made_at
      ) order by b.made_at desc, b.batch)
      from (
        select * from batches order by made_at desc, batch
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) b
    ), '[]'::jsonb)
  );
$$;

-- The stats, now with the founder places sold and those granted, the largest worlds, trash
-- included as it is still stored, and the accounts with the most karma.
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
    'founderPlaces', private.founder_places(),
    'foundersSold', private.founders_sold(),
    'foundersGranted', (
      select count(*) from public.entitlements e
      where e.product = private.founder_product() and e.source = 'grant'
        and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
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

revoke execute on function
  public.admin_accounts(text, integer, integer), public.admin_account_worlds(uuid, integer, integer),
  public.admin_flagged(integer, integer), public.admin_taken_down(integer, integer),
  public.admin_batches(integer, integer)
  from public, anon, authenticated;
grant execute on function
  public.admin_accounts(text, integer, integer), public.admin_account_worlds(uuid, integer, integer),
  public.admin_flagged(integer, integer), public.admin_taken_down(integer, integer),
  public.admin_batches(integer, integer)
  to service_role;
