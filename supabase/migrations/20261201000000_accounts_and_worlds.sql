-- Accounts and cloud worlds (PLAN M5, DATA_MODEL §5). Postgres owns a world's metadata and
-- membership; the document, in its Durable Object, owns its content.

create schema private;
grant usage on schema private to anon, authenticated;

create type public.world_role as enum ('owner', 'editor', 'viewer');

-- Each length is defined once, here, and read by the domain that holds a column to it and by
-- whatever trims a value to fit. apps/web/src/lib/account/limits.ts gives the same numbers to the
-- fields that edit them, and a test holds the two together.
create function private.display_name_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 60 $$;

create function private.world_name_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 120 $$;

create function private.world_description_max_length() returns integer
language sql immutable parallel safe set search_path = ''
as $$ select 2000 $$;

create domain public.display_name as text
  check (char_length(value) between 1 and private.display_name_max_length());
create domain public.world_name as text
  check (char_length(value) between 1 and private.world_name_max_length());
create domain public.world_description as text
  check (char_length(value) <= private.world_description_max_length());

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name public.display_name,
  avatar_url text,
  avatar_hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.worlds (
  -- Made by the client, so a guest world keeps its id when it is claimed (PLAN D21).
  id uuid primary key,
  owner_id uuid not null references public.profiles on delete cascade,
  name public.world_name not null,
  description public.world_description,
  thumbnail_key text,
  doc_bytes integer,
  visibility text not null default 'private' check (visibility in ('private', 'link', 'listed')),
  public_token_hash text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index worlds_owner_id_idx on public.worlds (owner_id);

create table public.world_members (
  world_id uuid not null references public.worlds on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role public.world_role not null,
  invited_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  primary key (world_id, user_id)
);
create index world_members_user_id_idx on public.world_members (user_id);
create index world_members_invited_by_idx on public.world_members (invited_by);
create unique index world_members_one_owner on public.world_members (world_id) where role = 'owner';

-- Every policy reads membership through these two, which run with their owner's rights, so a
-- policy on world_members never reads world_members through itself.

create function private.world_role_of(p_world_id uuid)
returns public.world_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.world_members m
  join public.worlds w on w.id = m.world_id
  where m.world_id = p_world_id
    and m.user_id = (select auth.uid())
    and (w.deleted_at is null or m.role = 'owner');
$$;

-- A world in the trash is seen by its owner alone.
create function private.my_world_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.world_id
  from public.world_members m
  join public.worlds w on w.id = m.world_id
  where m.user_id = (select auth.uid())
    and (w.deleted_at is null or m.role = 'owner');
$$;

revoke execute on function private.world_role_of(uuid), private.my_world_ids() from public;
grant execute on function private.world_role_of(uuid), private.my_world_ids() to authenticated;

alter table public.profiles enable row level security;
alter table public.worlds enable row level security;
alter table public.world_members enable row level security;

revoke all on table public.profiles, public.worlds, public.world_members from anon, authenticated;
grant select on table public.profiles, public.worlds, public.world_members to authenticated;
grant update (display_name, avatar_hidden) on table public.profiles to authenticated;
grant update (name, description) on table public.worlds to authenticated;

create policy "read own profile" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy "update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "members read worlds" on public.worlds
  for select to authenticated
  using (id in (select private.my_world_ids()));

create policy "editors rename worlds" on public.worlds
  for update to authenticated
  using ((select private.world_role_of(id)) in ('owner', 'editor'))
  with check ((select private.world_role_of(id)) in ('owner', 'editor'));

create policy "members read members" on public.world_members
  for select to authenticated
  using (world_id in (select private.my_world_ids()));

-- A profile for every account, named and pictured from the sign-in provider where it gives them.
create function private.create_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  given text := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    new.raw_user_meta_data ->> 'user_name'
  );
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    nullif(left(btrim(given), private.display_name_max_length()), ''),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  );
  return new;
end;
$$;
revoke execute on function private.create_profile() from public;

create trigger create_profile
  after insert on auth.users
  for each row execute function private.create_profile();

create function private.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger touch_updated_at
  before update of name, description on public.worlds
  for each row execute function private.touch_updated_at();

-- Making a world and claiming a guest world are the same call: the client's id, the world's row
-- and its owner's membership in one transaction (DATA_MODEL §5). Calling it again for a world the
-- caller already owns changes nothing, so a claim interrupted part way can simply be retried.
create function public.create_world(p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  existing_owner uuid;
begin
  if caller is null then
    raise exception 'sign in to make a cloud world' using errcode = 'insufficient_privilege';
  end if;

  insert into public.worlds (id, owner_id, name)
  values (p_id, caller, btrim(p_name))
  on conflict (id) do nothing;

  if not found then
    select owner_id into existing_owner from public.worlds where id = p_id;
    if existing_owner is distinct from caller then
      raise exception 'a world with this id already exists' using errcode = 'unique_violation';
    end if;
    return;
  end if;

  insert into public.world_members (world_id, user_id, role)
  values (p_id, caller, 'owner');
end;
$$;

create function public.trash_world(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_id) is distinct from 'owner' then
    raise exception 'only the owner can move a world to the trash' using errcode = 'insufficient_privilege';
  end if;
  update public.worlds set deleted_at = now() where id = p_id and deleted_at is null;
end;
$$;

create function public.restore_world(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if private.world_role_of(p_id) is distinct from 'owner' then
    raise exception 'only the owner can restore a world' using errcode = 'insufficient_privilege';
  end if;
  update public.worlds set deleted_at = null where id = p_id;
end;
$$;

revoke execute on function
  public.create_world(uuid, text), public.trash_world(uuid), public.restore_world(uuid)
  from public, anon;
grant execute on function
  public.create_world(uuid, text), public.trash_world(uuid), public.restore_world(uuid)
  to authenticated;
