-- What a world's page says of it in its head (PLAN D116), to whoever has its address: of a world
-- listed in the gallery what its card there shows, and of a world open to its link its name and
-- when its card was drawn, no more. A link's token rides after `#`, which no server is sent, so a
-- world open to its link is named by its address, as its card is already given (`public_card`).
-- A private world, one in the trash and a listed one whose owner is suspended are named to no one.

create function public.world_head(p_world_id uuid)
returns table (
  name text, description text, owner_name text, card_drawn_at timestamptz, listed boolean
)
language sql stable security definer set search_path = ''
as $$
  select c.name, c.description, c.owner_name, c.card_drawn_at, true
  from private.gallery_cards c
  where c.id = p_world_id
  union all
  select w.name::text, null, null, w.card_drawn_at, false
  from public.worlds w
  where w.id = p_world_id and w.visibility = 'link' and w.deleted_at is null;
$$;
revoke execute on function public.world_head(uuid) from public;
grant execute on function public.world_head(uuid) to anon, authenticated;
