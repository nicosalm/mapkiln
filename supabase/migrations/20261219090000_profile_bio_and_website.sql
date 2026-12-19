-- A profile's bio and website (PLAN D135), each its owner's to set or clear in account settings
-- and shown to anyone on the profile. A bio is one line with no control characters, so nothing
-- can be hidden in it; a website is an http or https address, so a link can only lead to a page.

create function private.bio_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 160 $$;

create function private.website_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 200 $$;

alter table public.profiles
  add column bio text,
  add column website text,
  add constraint profiles_bio_check check (
    bio is null
    or (char_length(bio) between 1 and private.bio_max_length() and bio !~ '[[:cntrl:]]')
  ),
  add constraint profiles_website_check check (
    website is null
    or (char_length(website) <= private.website_max_length() and website ~ '^https?://[^[:space:][:cntrl:]/?#]+\.[^[:space:][:cntrl:]]*$')
  );
grant select (bio, website) on table public.profiles to authenticated;
grant update (bio, website) on table public.profiles to authenticated;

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
