-- A world's thumbnail (PLAN D70, D101, DATA_MODEL §8): the picture its owner's browser draws, kept
-- in R2 under `thumbnails/<world id>/<when it was drawn, in ms>` and shown on its owner's own
-- worlds page only. The app's server writes it under the owner's session and names it here.

-- Names the thumbnail drawn at that time, unless a newer one is named already (two tabs may race),
-- and returns the key that nothing names any more, for the server to delete.
create function public.set_thumbnail(p_world_id uuid, p_drawn_at_ms bigint)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  previous text;
  next_key text := 'thumbnails/' || p_world_id || '/' || p_drawn_at_ms;
begin
  select thumbnail_key into previous from public.worlds
  where id = p_world_id and owner_id = (select auth.uid()) and private.second_factor_satisfied()
  for update;
  if not found then
    raise exception 'only a world''s owner sets its thumbnail' using errcode = 'insufficient_privilege';
  end if;
  if previous = next_key then
    return null;
  end if;
  if previous is not null and split_part(previous, '/', 3)::bigint > p_drawn_at_ms then
    return next_key;
  end if;
  update public.worlds set thumbnail_key = next_key where id = p_world_id;
  return previous;
end;
$$;
revoke execute on function public.set_thumbnail(uuid, bigint) from public, anon;
grant execute on function public.set_thumbnail(uuid, bigint) to authenticated;

-- The list gains the thumbnail, for the owner alone.
drop function public.my_worlds();
create function public.my_worlds()
returns table (
  id uuid,
  name text,
  description text,
  role public.world_role,
  owner_id uuid,
  owner_name text,
  doc_bytes integer,
  created_at timestamptz,
  updated_at timestamptz,
  deleted_at timestamptz,
  visibility text,
  member_count integer,
  thumbnail_key text
)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name::text, w.description::text, m.role, w.owner_id, p.display_name::text,
         w.doc_bytes, w.created_at, w.updated_at, w.deleted_at, w.visibility,
         (select count(*)::integer from public.world_members everyone where everyone.world_id = w.id),
         case when m.role = 'owner' then w.thumbnail_key end
  from public.world_members m
  join public.worlds w on w.id = m.world_id
  join public.profiles p on p.id = w.owner_id
  where m.user_id = (select auth.uid())
    and (w.deleted_at is null or m.role = 'owner')
    and private.second_factor_satisfied()
  order by w.updated_at desc;
$$;
revoke execute on function public.my_worlds() from public, anon;
grant execute on function public.my_worlds() to authenticated;
