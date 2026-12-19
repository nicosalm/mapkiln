-- A gallery card names its owner's username, so their name leads to their profile (PLAN D135).
-- The column is added last, so whatever reads the cards by position reads them as before.
create or replace view private.gallery_cards as
  select w.id, w.name::text as name, w.description::text as description, w.listed_at,
         w.vote_count as votes, w.owner_id, p.display_name::text as owner_name,
         case when p.photo_shown then p.photo_key end as owner_photo, w.card_drawn_at,
         p.username as owner_username
  from public.worlds w
  join public.profiles p on p.id = w.owner_id
  where w.visibility = 'listed' and w.deleted_at is null and p.suspended_at is null;

drop function public.gallery(text, integer, integer);
drop function public.gallery_card(uuid);
drop function private.gallery_rows(uuid);

create function private.gallery_rows(p_caller uuid)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer, owner_id uuid,
  owner_name text, owner_photo text, voted boolean, member boolean, card_drawn_at timestamptz,
  owner_username text
)
language sql stable set search_path = ''
as $$
  select c.id, c.name, c.description, c.listed_at, c.votes, c.owner_id, c.owner_name, c.owner_photo,
         exists (select 1 from public.world_votes v where v.world_id = c.id and v.user_id = p_caller),
         exists (select 1 from public.world_members m where m.world_id = c.id and m.user_id = p_caller),
         c.card_drawn_at, c.owner_username
  from private.gallery_cards c;
$$;
revoke execute on function private.gallery_rows(uuid) from public;

create function public.gallery(p_order text, p_limit integer, p_offset integer)
returns table (
  id uuid, name text, description text, listed_at timestamptz, votes integer, owner_id uuid,
  owner_name text, owner_photo text, voted boolean, member boolean, card_drawn_at timestamptz,
  owner_username text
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
  id uuid, name text, description text, listed_at timestamptz, votes integer, owner_id uuid,
  owner_name text, owner_photo text, voted boolean, member boolean, card_drawn_at timestamptz,
  owner_username text
)
language sql stable security definer set search_path = ''
as $$
  select r.* from private.gallery_rows((select auth.uid())) r where r.id = p_world_id;
$$;

revoke execute on function public.gallery(text, integer, integer), public.gallery_card(uuid) from public;
grant execute on function public.gallery(text, integer, integer), public.gallery_card(uuid)
  to anon, authenticated;
