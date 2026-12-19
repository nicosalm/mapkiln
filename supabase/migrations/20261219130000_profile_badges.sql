-- What earns a profile's badges (PLAN D135), beside its karma: how many worlds it lists, the votes
-- on its most voted one, and how many other people have edited a world with it, owners and editors
-- of a world not in the trash. The app picks each kind's level from these.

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
    from private.gallery_rows((select auth.uid())) r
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
      join public.worlds w on w.id = mine.world_id and w.deleted_at is null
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
