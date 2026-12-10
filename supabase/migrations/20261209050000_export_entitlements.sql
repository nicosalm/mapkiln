-- What a world may be exported as (PLAN D48, D87): the size of its image and whether as SVG follow
-- its owner's plan, since only a world's owner pays. The people in a world read its owner's
-- entitlements; a guest's own world, and a world shown to someone not in it, are exported as the
-- free tier allows, which anyone may read.

-- The entitlements of a world's owner, for anyone in the world.
create function public.world_entitlements(p_world_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_world_id) is null then
    raise exception 'not a member of this world' using errcode = 'insufficient_privilege';
  end if;
  return (
    select private.effective_entitlements(w.owner_id) from public.worlds w where w.id = p_world_id
  );
end;
$$;
revoke execute on function public.world_entitlements(uuid) from public, anon;
grant execute on function public.world_entitlements(uuid) to authenticated;

-- The free tier's entitlements, as the pricing page says them, for anyone.
create function public.free_entitlements()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select private.effective_entitlements(null);
$$;
revoke execute on function public.free_entitlements() from public;
grant execute on function public.free_entitlements() to anon, authenticated;
