-- The worlds page says how each world is shared (PLAN D70): open to its link or not, and how many
-- people are in it.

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
  member_count integer
)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name::text, w.description::text, m.role, w.owner_id, p.display_name::text,
         w.doc_bytes, w.created_at, w.updated_at, w.deleted_at, w.visibility,
         (select count(*)::integer from public.world_members everyone where everyone.world_id = w.id)
  from public.world_members m
  join public.worlds w on w.id = m.world_id
  join public.profiles p on p.id = w.owner_id
  where m.user_id = (select auth.uid())
    and (w.deleted_at is null or m.role = 'owner')
  order by w.updated_at desc;
$$;

revoke execute on function public.my_worlds() from public, anon;
grant execute on function public.my_worlds() to authenticated;
