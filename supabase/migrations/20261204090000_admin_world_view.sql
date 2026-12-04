-- A world opened to read by an admin, with a reason (PLAN D46, DATA_MODEL §6). The admin area
-- writes `world.view_content` to the audit log, then takes a token that opens one world for a
-- short while, through the same path as a public link: the room lets its holder in to view,
-- sending them no one's presence and taking none of theirs, and never to write.

create table public.admin_view_tokens (
  token text primary key,
  world_id uuid not null references public.worlds on delete cascade,
  admin_id uuid not null,
  expires_at timestamptz not null
);
alter table public.admin_view_tokens enable row level security;
revoke all on table public.admin_view_tokens from anon, authenticated;

-- How long a token opens its world.
create function private.admin_view_minutes() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 15 $$;

create function public.admin_view_token(p_world uuid, p_admin uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  fresh text := private.new_token();
begin
  delete from public.admin_view_tokens where expires_at <= now();
  insert into public.admin_view_tokens (token, world_id, admin_id, expires_at)
  values (fresh, p_world, p_admin, now() + make_interval(mins => private.admin_view_minutes()));
  return fresh;
end;
$$;
revoke execute on function public.admin_view_token(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_view_token(uuid, uuid) to service_role;

-- The world a link opens to view: its public link while it is shared, or an admin's token while
-- it lasts, whatever the world's sharing.
create or replace function public.public_world(p_token text)
returns table (id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name::text
  from public.worlds w
  where w.public_token = p_token and w.visibility <> 'private' and w.deleted_at is null
  union all
  select w.id, w.name::text
  from public.admin_view_tokens t
  join public.worlds w on w.id = t.world_id
  where t.token = p_token and t.expires_at > now();
$$;
