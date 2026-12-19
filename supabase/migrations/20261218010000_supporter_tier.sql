-- One paid tier, Supporter, and no founder lifetime or founder mark (PLAN D87, D91; DATA_MODEL §5).
-- Regular becomes Supporter and gains commercial use; Ultimate folds into it. The founder lifetime's
-- offer and checkout go, and with them the founder mark: an avatar carries only the staff mark,
-- which the app's server adds, so the gallery, the people in a world and the admin area no longer
-- ask Postgres for one. A row of entitlements names a tier or holds grants, and nothing else. The
-- gallery is ordered Latest, by when each world was listed, or Popular, by its votes (PLAN D86),
-- which replaces Hot's votes over age.

update public.entitlement_config set updated_at = now(), config = $config${
  "free": { "maxWorlds": 3, "maxEditors": 2, "historyDays": 7, "exportPngPx": 4096, "features": [] },
  "tiers": {
    "supporter": { "maxWorlds": 50, "maxEditors": 10, "historyDays": null, "exportPngPx": 8192, "features": ["exportSvg", "commercialUse"] }
  },
  "fairUseWorlds": 1000
}$config$;

alter table public.entitlements drop constraint entitlements_tier_check;
update public.entitlements set tier = 'supporter' where tier in ('regular', 'ultimate');
alter table public.entitlements add constraint entitlements_tier_check check (tier = 'supporter');

alter table public.promo_codes drop constraint promo_codes_tier_check;
update public.promo_codes set tier = 'supporter' where tier in ('regular', 'ultimate');
alter table public.promo_codes add constraint promo_codes_tier_check check (tier = 'supporter');

drop function public.founder_offer();
drop function private.founder_sales_end();
drop function public.record_founder_purchase(uuid, text, text);
drop function public.end_founder_purchase(text);

-- The gallery's cards, without the owner's founder mark, and its two orders.
drop function public.gallery(text, integer, integer);
drop function public.gallery_card(uuid);
drop function private.gallery_rows(uuid);
drop view private.gallery_cards;

create view private.gallery_cards as
  select w.id, w.name::text as name, w.description::text as description, w.listed_at,
         w.vote_count as votes, w.owner_id, p.display_name::text as owner_name, w.card_drawn_at
  from public.worlds w
  join public.profiles p on p.id = w.owner_id
  where w.visibility = 'listed' and w.deleted_at is null and p.suspended_at is null;

create function private.gallery_rows(p_caller uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer,
  owner_id uuid, owner_name text, voted boolean, member boolean, card_drawn_at timestamptz
)
language sql stable set search_path = ''
as $$
  select c.id, c.name, c.description, c.listed_at, c.votes, c.owner_id, c.owner_name,
         exists (select 1 from public.world_votes v where v.world_id = c.id and v.user_id = p_caller),
         exists (select 1 from public.world_members m where m.world_id = c.id and m.user_id = p_caller),
         c.card_drawn_at
  from private.gallery_cards c;
$$;
revoke execute on function private.gallery_rows(uuid) from public;

create function public.gallery(p_order text, p_limit integer, p_offset integer)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer,
  owner_id uuid, owner_name text, voted boolean, member boolean, card_drawn_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_order not in ('latest', 'score') then
    raise exception 'the gallery is ordered latest or score' using errcode = 'check_violation';
  end if;
  return query
    select r.*
    from private.gallery_rows((select auth.uid())) r
    order by case when p_order = 'score' then r.votes end desc nulls last, r.listed_at desc, r.id
    limit least(greatest(p_limit, 0), private.gallery_page_max())
    offset greatest(p_offset, 0);
end;
$$;

create function public.gallery_card(p_world_id uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer,
  owner_id uuid, owner_name text, voted boolean, member boolean, card_drawn_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select r.* from private.gallery_rows((select auth.uid())) r where r.id = p_world_id;
$$;

revoke execute on function public.gallery(text, integer, integer), public.gallery_card(uuid) from public;
grant execute on function public.gallery(text, integer, integer), public.gallery_card(uuid)
  to anon, authenticated;

-- The people a world shows an avatar for, to anyone in it: its members and whoever kept a version
-- of it. The app's server marks those who are staff.
drop function public.world_marks(uuid);
create function public.world_marks(p_world_id uuid)
returns table (user_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_world_id) is null then
    raise exception 'not a member of this world' using errcode = 'insufficient_privilege';
  end if;
  return query
    select m.user_id from public.world_members m where m.world_id = p_world_id
    union
    select v.created_by from public.world_versions v
    where v.world_id = p_world_id and v.created_by is not null;
end;
$$;
revoke execute on function public.world_marks(uuid) from public, anon;
grant execute on function public.world_marks(uuid) to authenticated;

-- An account's own rows, each running or not by Postgres's clock, which tells the plan.
drop function public.my_holdings();
create function public.my_holdings()
returns table (tier text, starts_at timestamptz, ends_at timestamptz, running boolean)
language sql stable security definer set search_path = ''
as $$
  select e.tier, e.starts_at, e.ends_at,
         e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
  from public.entitlements e
  where e.user_id = (select auth.uid()) and private.second_factor_satisfied()
  order by e.created_at desc;
$$;
revoke execute on function public.my_holdings() from public, anon;
grant execute on function public.my_holdings() to authenticated;

create or replace function public.admin_accounts(p_query text, p_limit integer, p_offset integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with found as (
    select u.id, u.email::text as email, p.display_name::text as display_name, p.username, u.created_at,
           p.last_seen_at, p.suspended_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    where btrim(p_query) = ''
       or u.id::text = lower(btrim(p_query))
       or u.email ilike '%' || btrim(p_query) || '%'
       or p.display_name ilike '%' || btrim(p_query) || '%'
       or p.username like '%' || lower(ltrim(btrim(p_query), '@')) || '%'
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id,
        'email', f.email,
        'displayName', f.display_name,
        'username', f.username,
        'createdAt', f.created_at,
        'lastSeenAt', f.last_seen_at,
        'suspendedAt', f.suspended_at
      ) order by f.created_at desc, f.id)
      from (
        select * from found order by created_at desc, id
        limit private.page_limit(p_limit) offset greatest(p_offset, 0)
      ) f
    ), '[]'::jsonb)
  );
$$;

create or replace function public.admin_account(p_user uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'displayName', p.display_name,
    'username', p.username,
    'createdAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'lastSeenAt', p.last_seen_at,
    'suspendedAt', p.suspended_at,
    'secondFactor', exists (
      select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'
    ),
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

drop function private.hot_score(integer, timestamptz);
drop function private.hot_gravity();
drop function private.hot_offset_hours();

drop function private.holds_founder(uuid);
drop function private.founders_sold();
drop function private.founder_places();
drop function private.founder_product();

-- A founder row gave the mark and Supporter both; with the mark gone it gives Supporter alone.
drop index public.entitlements_payment_ref_idx;
alter table public.entitlements drop column payment_ref;
alter table public.entitlements drop column product;
