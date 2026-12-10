-- What someone in a world reads of it and of the others in it, held to what they are shown (the
-- security review of 2026-12-08).

-- A world's row was readable whole by everyone in it: its public link's token among the rest,
-- which the share settings show its owner alone (`world_sharing`), and which a private world keeps
-- for when its link is opened again. Its members read what the app reads of the row directly, its
-- name and description; the rest reaches each through the functions that decide who is given
-- what (`my_worlds`, `world_sharing`). A column added later is given to no one until it is granted.
revoke select on table public.worlds from authenticated;
grant select (id, name, description) on table public.worlds to authenticated;

-- A photo its owner hid (PLAN D54) was still handed to everyone in a world with them, for the
-- page to leave out. It stays here now.
create or replace function public.world_people(p_world_id uuid)
returns table (
  user_id uuid,
  role public.world_role,
  display_name text,
  avatar_url text,
  avatar_hidden boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_world_id) is null then
    raise exception 'not a member of this world' using errcode = 'insufficient_privilege';
  end if;
  return query
    select m.user_id, m.role, p.display_name::text,
           case when p.avatar_hidden then null else p.avatar_url end, p.avatar_hidden
    from public.world_members m
    join public.profiles p on p.id = m.user_id
    where m.world_id = p_world_id
    order by m.role, m.created_at;
end;
$$;

create or replace function public.world_history(p_world_id uuid)
returns table (
  id uuid,
  kind text,
  name text,
  doc_bytes integer,
  created_at timestamptz,
  created_by uuid,
  creator_name text,
  creator_avatar_url text,
  creator_avatar_hidden boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(private.world_role_of(p_world_id) not in ('owner', 'editor'), true) then
    raise exception 'only those who may edit a world see its versions' using errcode = 'insufficient_privilege';
  end if;
  return query
    select v.id, v.kind, v.name, v.doc_bytes, v.created_at, v.created_by,
           p.display_name::text, case when p.avatar_hidden then null else p.avatar_url end, p.avatar_hidden
    from public.world_versions v
    left join public.profiles p on p.id = v.created_by
    where v.world_id = p_world_id
    order by v.created_at desc, v.id;
end;
$$;
