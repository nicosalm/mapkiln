-- A person's profile, open to anyone at their username (PLAN D135): their display name, username
-- and photo, when they joined, their karma, whether they are a Supporter now, and their listed
-- worlds most voted and most recently listed, each as the gallery's cards are, so each says
-- whether the person asking voted for it. A suspended account has no profile, as its worlds have
-- left the gallery.
create function public.profile(p_username text, p_cards integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with person as (
    select p.id, p.display_name::text as display_name, p.username, p.created_at,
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
revoke execute on function public.profile(text, integer) from public;
grant execute on function public.profile(text, integer) to anon, authenticated;
