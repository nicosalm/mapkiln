-- The gallery reads the cards it gives, and no more. Its rows were a function with a setting of
-- its own, which Postgres cannot look into: every listed world was built, its owner and its two
-- lookups with it, before one was picked or the rest left out. What it is made of is named with its
-- schema, so it needs no search path of its own; without one it is worked into the query that asks.
create or replace function private.gallery_rows(p_caller uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer, owner_id uuid,
  owner_name text, owner_photo text, voted boolean, member boolean, card_drawn_at timestamptz,
  owner_username text
)
language sql stable
as $$
  select c.id, c.name, c.description, c.listed_at, c.votes, c.owner_id, c.owner_name, c.owner_photo,
         exists (select 1 from public.world_votes v where v.world_id = c.id and v.user_id = p_caller),
         exists (select 1 from public.world_members m where m.world_id = c.id and m.user_id = p_caller),
         c.card_drawn_at, c.owner_username
  from private.gallery_cards c;
$$;

-- One index to each order the gallery is read in, of the listed worlds alone.
create index worlds_listed_latest_idx on public.worlds (listed_at desc, id)
  where visibility = 'listed' and deleted_at is null;
create index worlds_listed_score_idx on public.worlds (vote_count desc, listed_at desc, id)
  where visibility = 'listed' and deleted_at is null;

-- Each order is a query of its own, so that its index gives it.
create or replace function public.gallery(p_order text, p_limit integer, p_offset integer)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer, owner_id uuid,
  owner_name text, owner_photo text, voted boolean, member boolean, card_drawn_at timestamptz,
  owner_username text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_limit integer := least(greatest(p_limit, 0), private.gallery_page_max());
  v_offset integer := greatest(p_offset, 0);
begin
  if p_order = 'score' then
    return query
      select r.* from private.gallery_rows(v_caller) r
      order by r.votes desc, r.listed_at desc, r.id
      limit v_limit offset v_offset;
  elsif p_order = 'latest' then
    return query
      select r.* from private.gallery_rows(v_caller) r
      order by r.listed_at desc, r.id
      limit v_limit offset v_offset;
  else
    raise exception 'the gallery is ordered latest or score' using errcode = 'check_violation';
  end if;
end;
$$;

-- One card, and a profile's, are picked from the rows by their index in the same way. The caller is
-- given as a call and not as a query of its own, which would again keep Postgres from looking in.
create or replace function public.gallery_card(p_world_id uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer, owner_id uuid,
  owner_name text, owner_photo text, voted boolean, member boolean, card_drawn_at timestamptz,
  owner_username text
)
language sql stable security definer set search_path = ''
as $$
  select r.* from private.gallery_rows(auth.uid()) r where r.id = p_world_id;
$$;

create or replace function public.profile(p_username text, p_cards integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with person as (
    select p.id, p.display_name::text as display_name, p.username, p.created_at, p.bio, p.website,
           case when p.photo_shown then p.photo_key end as photo
    from public.profiles p
    where p.username = lower(btrim(p_username)) and p.suspended_at is null
  ),
  cards as (
    select r.*
    from private.gallery_rows(auth.uid()) r
    where r.owner_id = (select id from person)
  ),
  shown as (
    select least(greatest(p_cards, 0), private.gallery_page_max()) as count
  )
  select jsonb_build_object(
    'id', person.id,
    'displayName', person.display_name,
    'username', person.username,
    'photo', person.photo,
    'bio', person.bio,
    'website', person.website,
    'memberSince', person.created_at,
    'karma', (select coalesce(sum(c.votes), 0) from cards c),
    'listedCount', (select count(*) from cards),
    'bestVotes', (select coalesce(max(c.votes), 0) from cards c),
    'coeditors', (
      select count(distinct other.user_id)
      from public.world_members mine
      join public.worlds w on w.id = mine.world_id and w.deleted_at is null and w.visibility = 'listed'
      join public.world_members other on other.world_id = mine.world_id
      where mine.user_id = person.id and mine.role in ('owner', 'editor')
        and other.user_id <> person.id and other.role in ('owner', 'editor')
    ),
    'supporter', exists (
      select 1 from public.entitlements e
      where e.user_id = person.id and e.tier = 'supporter'
        and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
    ),
    'popular', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.votes desc, c.listed_at desc, c.id)
      from (
        select * from cards order by votes desc, listed_at desc, id limit (select count from shown)
      ) c
    ), '[]'::jsonb),
    'latest', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.listed_at desc, c.id)
      from (select * from cards order by listed_at desc, id limit (select count from shown)) c
    ), '[]'::jsonb)
  )
  from person;
$$;
